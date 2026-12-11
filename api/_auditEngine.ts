import crypto from 'node:crypto';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export const VALID_CATEGORIES = [
  'Income & Payroll',
  'Housing & Utilities',
  'Software & Subscriptions',
  'Dining & Groceries',
  'Transfers & Remittance',
  'Bank Fees & Interest',
  'Travel & Transport',
  'Healthcare & Insurance',
  'Shopping & Retail',
  'Other',
] as const;

export type ValidCategory = (typeof VALID_CATEGORIES)[number];

export interface RawExtractedTx {
  date?: string;
  description?: string;
  merchant?: string;
  category?: string;
  type?: string;
  amount?: number;
  balanceAfter?: number | null;
  flagReason?: string | null;
  isRecurring?: boolean;
  emailIndex?: number | null;
}

export interface RawExtractedFinding {
  severity?: string;
  kind?: string;
  title?: string;
  detail?: string;
  impactAmount?: number | null;
  relatedIndices?: number[];
}

export interface RawAuditPayload {
  bankName?: string;
  accountSuffix?: string | null;
  periodLabel?: string;
  currency?: string;
  openingBalance?: number | null;
  closingBalance?: number | null;
  reportedInflows?: number | null;
  reportedOutflows?: number | null;
  executiveSummary?: string;
  transactions?: RawExtractedTx[];
  findings?: RawExtractedFinding[];
}

export function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Not raw JSON
  }
  return raw;
}

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('ECONNRESET') ||
    raw.includes('fetch failed')
  );
}

export async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    config?: Record<string, unknown>;
  }
) {
  const attempts: Array<{ model: string; delayMs: number; dropThinking?: boolean }> = [
    { model: PRIMARY_GEMINI_MODEL, delayMs: 0 },
    { model: PRIMARY_GEMINI_MODEL, delayMs: 900 },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 1400, dropThinking: true },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 2200, dropThinking: true },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      const jitter = Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, attempt.delayMs + jitter));
    }
    try {
      const config = attempt.dropThinking
        ? (() => {
            const rest = { ...(params.config ?? {}) };
            delete rest.thinkingConfig;
            return rest;
          })()
        : params.config;

      return await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents as never,
        config: config as never,
      });
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

export function safeParseAuditJson(rawText: string | undefined): RawAuditPayload {
  const trimmed = (rawText ?? '{}').trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as RawAuditPayload;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as RawAuditPayload;
    }
    throw new Error(
      'Could not parse structured audit output from AI response. Please try again.'
    );
  }
}

export function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const msg = extractErrorMessage(err);
  if (raw === 'MISSING_API_KEY') {
    return {
      status: 400,
      message:
        'Gemini API key is not configured. Add GEMINI_API_KEY in your hosting Environment Variables or Settings > Secrets.',
    };
  }
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected or lacks permission. Verify GEMINI_API_KEY in your Environment Variables.',
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      message:
        'The AI analysis service is temporarily busy due to high demand. Please retry in a few seconds.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini rate limit or quota reached. Wait a moment and retry, or check your API quota.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'Requested Gemini model is unavailable right now.',
    };
  }
  return {
    status: 500,
    message: msg || 'Analysis failed while processing the financial document.',
  };
}

function normalizeCategory(raw: string | undefined): ValidCategory {
  if (!raw) return 'Other';
  const match = VALID_CATEGORIES.find(
    (c) => c.toLowerCase() === raw.trim().toLowerCase()
  );
  if (match) return match;
  const lower = raw.toLowerCase();
  if (lower.includes('income') || lower.includes('salary') || lower.includes('payroll'))
    return 'Income & Payroll';
  if (lower.includes('housing') || lower.includes('rent') || lower.includes('utilit'))
    return 'Housing & Utilities';
  if (lower.includes('software') || lower.includes('sub'))
    return 'Software & Subscriptions';
  if (lower.includes('dining') || lower.includes('food') || lower.includes('grocer'))
    return 'Dining & Groceries';
  if (lower.includes('transfer') || lower.includes('remit') || lower.includes('wire'))
    return 'Transfers & Remittance';
  if (lower.includes('fee') || lower.includes('interest') || lower.includes('charge'))
    return 'Bank Fees & Interest';
  if (lower.includes('travel') || lower.includes('transport') || lower.includes('uber'))
    return 'Travel & Transport';
  if (lower.includes('health') || lower.includes('insur') || lower.includes('medical'))
    return 'Healthcare & Insurance';
  if (lower.includes('shop') || lower.includes('retail'))
    return 'Shopping & Retail';
  return 'Other';
}

function normalizeCurrency(raw: string | undefined): string {
  if (!raw) return 'NGN';
  if (
    raw.includes('₦') ||
    raw.toUpperCase().includes('NAIRA') ||
    raw.toUpperCase().includes('NGN')
  ) {
    return 'NGN';
  }
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (cleaned.length === 3) return cleaned;
  if (raw.includes('$')) return 'USD';
  if (raw.includes('£') || raw.toUpperCase().includes('GBP')) return 'GBP';
  if (raw.includes('€') || raw.toUpperCase().includes('EUR')) return 'EUR';
  return 'NGN';
}

function buildStatementSchema() {
  return {
    type: Type.OBJECT,
    properties: {
      bankName: {
        type: Type.STRING,
        description: 'Financial institution or bank name shown on the statement.',
      },
      accountSuffix: {
        type: Type.STRING,
        description:
          'Last 4 digits or masked account identifier if visible, else empty string.',
      },
      periodLabel: {
        type: Type.STRING,
        description: 'Statement period such as "Nov 1 – Nov 30, 2026".',
      },
      currency: {
        type: Type.STRING,
        description:
          '3-letter ISO currency code (default NGN for Nigerian Naira, or USD, EUR, GBP if explicitly printed).',
      },
      openingBalance: {
        type: Type.NUMBER,
        description: 'Opening balance if explicitly printed, else null.',
        nullable: true,
      },
      closingBalance: {
        type: Type.NUMBER,
        description: 'Closing balance if explicitly printed, else null.',
        nullable: true,
      },
      reportedInflows: {
        type: Type.NUMBER,
        description:
          'Total credits/deposits printed in statement summary if available, else null.',
        nullable: true,
      },
      reportedOutflows: {
        type: Type.NUMBER,
        description:
          'Total debits/withdrawals printed in statement summary if available, else null.',
        nullable: true,
      },
      executiveSummary: {
        type: Type.STRING,
        description:
          'Concise 2-3 sentence forensic auditor overview of cashflow health, anomalies, and reconciliation.',
      },
      transactions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            date: {
              type: Type.STRING,
              description: 'ISO date YYYY-MM-DD.',
            },
            description: {
              type: Type.STRING,
              description: 'Original narration or transaction description.',
            },
            merchant: {
              type: Type.STRING,
              description: 'Clean normalized merchant or counterparty name.',
            },
            category: {
              type: Type.STRING,
              description:
                'One of: Income & Payroll, Housing & Utilities, Software & Subscriptions, Dining & Groceries, Transfers & Remittance, Bank Fees & Interest, Travel & Transport, Healthcare & Insurance, Shopping & Retail, Other',
            },
            type: {
              type: Type.STRING,
              description: 'Either "credit" (money in) or "debit" (money out).',
            },
            amount: {
              type: Type.NUMBER,
              description: 'Positive numeric transaction amount.',
            },
            balanceAfter: {
              type: Type.NUMBER,
              description: 'Running balance after transaction if printed, else null.',
              nullable: true,
            },
            flagReason: {
              type: Type.STRING,
              description:
                'Short audit flag reason if suspicious, duplicate, unexpected fee, or outlier, else null.',
              nullable: true,
            },
            isRecurring: {
              type: Type.BOOLEAN,
              description:
                'True if this appears to be a recurring subscription, rent, utility, or payroll.',
            },
            emailIndex: {
              type: Type.INTEGER,
              description:
                '1-based EMAIL # index if applicable, else null.',
              nullable: true,
            },
          },
          required: [
            'date',
            'description',
            'merchant',
            'category',
            'type',
            'amount',
            'isRecurring',
          ],
        },
      },
      findings: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            severity: {
              type: Type.STRING,
              description: 'One of: critical, warning, nominal',
            },
            kind: {
              type: Type.STRING,
              description:
                'One of: duplicate, fee, anomaly, subscription, reconciliation, cashflow',
            },
            title: {
              type: Type.STRING,
              description: 'Short clear finding headline.',
            },
            detail: {
              type: Type.STRING,
              description:
                'Concrete evidence-backed audit explanation citing amounts and dates.',
            },
            impactAmount: {
              type: Type.NUMBER,
              description: 'Monetary impact if applicable, else null.',
              nullable: true,
            },
            relatedIndices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
              description:
                '0-based indices into the transactions array related to this finding.',
            },
          },
          required: ['severity', 'kind', 'title', 'detail', 'relatedIndices'],
        },
      },
    },
    required: [
      'bankName',
      'periodLabel',
      'currency',
      'executiveSummary',
      'transactions',
      'findings',
    ],
  };
}

function finalizeAuditResult(
  raw: RawAuditPayload,
  meta: {
    fileName: string;
    docSource: 'pdf_upload' | 'gmail_attachment' | 'gmail_alerts';
    txSource: 'pdf' | 'gmail';
  }
) {
  const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const currency = normalizeCurrency(raw.currency);

  const transactions = (raw.transactions ?? [])
    .filter(
      (tx) =>
        typeof tx.amount === 'number' && Number.isFinite(tx.amount) && tx.amount > 0
    )
    .map((tx, idx) => {
      const txType: 'credit' | 'debit' =
        String(tx.type).toLowerCase() === 'credit' ? 'credit' : 'debit';
      const cleanedDate = /^\d{4}-\d{2}-\d{2}/.test(String(tx.date ?? ''))
        ? String(tx.date).slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      return {
        id: `${docId}-tx-${idx}`,
        date: cleanedDate,
        description: String(tx.description ?? 'Transaction').trim(),
        merchant: String(tx.merchant || tx.description || 'Unknown').trim(),
        category: normalizeCategory(tx.category),
        type: txType,
        amount: Math.abs(Number(tx.amount)),
        currency,
        balanceAfter:
          typeof tx.balanceAfter === 'number' && Number.isFinite(tx.balanceAfter)
            ? tx.balanceAfter
            : null,
        source: meta.txSource,
        sourceRef: meta.fileName,
        flagReason: tx.flagReason ? String(tx.flagReason).trim() : null,
        isRecurring: Boolean(tx.isRecurring),
        matchedReceipt: null,
      };
    });

  let computedInflows = 0;
  let computedOutflows = 0;
  for (const tx of transactions) {
    if (tx.type === 'credit') computedInflows += tx.amount;
    else computedOutflows += tx.amount;
  }

  const findings = (raw.findings ?? []).map((f, idx) => {
    const sev =
      f.severity === 'critical' || f.severity === 'warning'
        ? f.severity
        : 'nominal';
    const validKinds = [
      'duplicate',
      'fee',
      'anomaly',
      'subscription',
      'reconciliation',
      'cashflow',
    ];
    const kind = validKinds.includes(String(f.kind))
      ? (f.kind as
          | 'duplicate'
          | 'fee'
          | 'anomaly'
          | 'subscription'
          | 'reconciliation'
          | 'cashflow')
      : 'cashflow';

    const relatedTransactionIds = (f.relatedIndices ?? [])
      .filter((i) => Number.isInteger(i) && i >= 0 && i < transactions.length)
      .map((i) => transactions[i].id);

    return {
      id: `${docId}-find-${idx}`,
      severity: sev as 'critical' | 'warning' | 'nominal',
      kind,
      title: String(f.title ?? 'Audit Observation').trim(),
      detail: String(f.detail ?? '').trim(),
      impactAmount:
        typeof f.impactAmount === 'number' && Number.isFinite(f.impactAmount)
          ? f.impactAmount
          : null,
      currency,
      relatedTransactionIds,
    };
  });

  const seenDebits = new Map<string, number>();
  const duplicatePairs: Array<[number, number]> = [];
  for (let i = 0; i < transactions.length; i += 1) {
    const tx = transactions[i];
    if (tx.type !== 'debit') continue;
    const key = `${tx.date}|${tx.amount.toFixed(2)}|${tx.merchant
      .toLowerCase()
      .slice(0, 18)}`;
    const prevIdx = seenDebits.get(key);
    if (prevIdx !== undefined) {
      duplicatePairs.push([prevIdx, i]);
      if (!transactions[i].flagReason) {
        transactions[i].flagReason = 'Duplicate same-day debit';
      }
      if (!transactions[prevIdx].flagReason) {
        transactions[prevIdx].flagReason = 'Duplicate same-day debit';
      }
    } else {
      seenDebits.set(key, i);
    }
  }

  if (
    duplicatePairs.length > 0 &&
    !findings.some((f) => f.kind === 'duplicate')
  ) {
    const relatedIds = Array.from(
      new Set(
        duplicatePairs.flatMap(([a, b]) => [
          transactions[a].id,
          transactions[b].id,
        ])
      )
    );
    const totalImpact = duplicatePairs.reduce(
      (sum, [, b]) => sum + transactions[b].amount,
      0
    );
    findings.unshift({
      id: `${docId}-find-dup`,
      severity: 'critical',
      kind: 'duplicate',
      title: `${duplicatePairs.length} potential duplicate charge${
        duplicatePairs.length > 1 ? 's' : ''
      } detected`,
      detail:
        'Identical debit amounts to the same merchant on the same date were found during ledger verification.',
      impactAmount: totalImpact,
      currency,
      relatedTransactionIds: relatedIds,
    });
  }

  const openingBalance =
    typeof raw.openingBalance === 'number' && Number.isFinite(raw.openingBalance)
      ? raw.openingBalance
      : null;
  const closingBalance =
    typeof raw.closingBalance === 'number' && Number.isFinite(raw.closingBalance)
      ? raw.closingBalance
      : null;

  let reconciliationDelta: number | null = null;
  let reconciled = true;

  if (openingBalance !== null && closingBalance !== null) {
    const expectedClosing = openingBalance + computedInflows - computedOutflows;
    reconciliationDelta = Number((closingBalance - expectedClosing).toFixed(2));
    reconciled = Math.abs(reconciliationDelta) <= 0.05;

    if (!reconciled && !findings.some((f) => f.kind === 'reconciliation')) {
      findings.unshift({
        id: `${docId}-find-recon`,
        severity: 'warning',
        kind: 'reconciliation',
        title: 'Statement balance variance detected',
        detail: `Opening balance (${openingBalance.toFixed(
          2
        )}) plus extracted net cashflow differs from printed closing balance (${closingBalance.toFixed(
          2
        )}) by ${Math.abs(reconciliationDelta).toFixed(
          2
        )} ${currency}. Some line items or multi-page subtotals may differ.`,
        impactAmount: Math.abs(reconciliationDelta),
        currency,
        relatedTransactionIds: [],
      });
    }
  }

  const document = {
    id: docId,
    fileName: meta.fileName,
    source: meta.docSource,
    bankName: String(raw.bankName || 'Financial Institution').trim(),
    accountSuffix: raw.accountSuffix ? String(raw.accountSuffix).trim() : null,
    periodLabel: String(raw.periodLabel || 'Audited Period').trim(),
    currency,
    openingBalance,
    closingBalance,
    reportedInflows:
      typeof raw.reportedInflows === 'number' && Number.isFinite(raw.reportedInflows)
        ? raw.reportedInflows
        : null,
    reportedOutflows:
      typeof raw.reportedOutflows === 'number' &&
      Number.isFinite(raw.reportedOutflows)
        ? raw.reportedOutflows
        : null,
    computedInflows: Number(computedInflows.toFixed(2)),
    computedOutflows: Number(computedOutflows.toFixed(2)),
    reconciliationDelta,
    reconciled,
    transactionCount: transactions.length,
    auditedAt: new Date().toISOString(),
    executiveSummary: String(
      raw.executiveSummary ||
        `Audited ${transactions.length} transactions across ${
          raw.periodLabel || meta.fileName
        }.`
    ).trim(),
  };

  return { document, transactions, findings };
}

export async function runStatementAudit(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  sourceType: 'pdf_upload' | 'gmail_attachment';
}) {
  const ai = getGenAIClient();
  const lowerName = params.fileName.toLowerCase();
  const isEmailFile =
    lowerName.endsWith('.eml') ||
    lowerName.includes('email') ||
    lowerName.includes('sms') ||
    lowerName.includes('alert') ||
    params.mimeType === 'text/plain';

  const promptText = isEmailFile
    ? `You are a Forensic Financial Auditor & Cashflow Analyst.
Analyze the attached bank alert emails, Nigerian bank SMS alerts, WhatsApp transfer confirmations, OPay/PalmPay/Kuda/Moniepoint wallet receipts, or text ledger (${params.fileName}) and extract ALL confirmed financial transactions.
Rules:
1. Extract every real credit or debit transaction with exact ISO dates (YYYY-MM-DD), original descriptions/SMS text, clean normalized merchant or recipient person names, and positive numeric amounts. Ignore OTP, login, or marketing messages.
2. NEVER merge, collapse, or skip repeated or identical transfers—if the user sent the exact same amount to the same person multiple times (even on the same day), output a separate transaction entry for EVERY occurrence.
3. Recognize Nigerian bank SMS formats (e.g. "Acct: XXX4821 Amt: NGN15,000.00 DR Desc: NIP TRF TO...", GTBank, Zenith, Access, UBA, FirstBank, Fidelity, Stanbic) as well as fintech wallet alerts (OPay, PalmPay, Kuda, Moniepoint, Carbon) and WhatsApp transfer receipts. For peer-to-peer transfers, set merchant to the full recipient/sender person name when present.
4. Detect currency accurately (default NGN for Nigerian Naira ₦ or Nigerian banks/fintechs, else USD, EUR, GBP, CAD if explicitly shown).
5. Set bankName to the detected institution or fintech wallet (e.g. "OPay Wallet", "PalmPay", "Kuda Bank", "GTBank Alerts") or "Email & SMS Alerts", and periodLabel to the date range of extracted transactions.
6. Classify each transaction into standard categories and mark recurring charges (subscriptions, rent, salaries, utilities) with isRecurring=true.
7. Flag suspicious items in flagReason: duplicate charges, unexpected bank/SMS/EMTL/stamp-duty/FX/overdraft fees, unusually large outflows, or price increases.
8. Provide clear audit findings referencing exact transaction indices (0-based) in relatedIndices.`
    : `You are a Certified Forensic Financial Auditor & Cashflow Analyst.
Analyze the attached bank statement (${params.fileName}) thoroughly and extract ALL transactions accurately.
Rules:
1. Extract every credit and debit line item with exact ISO dates (YYYY-MM-DD), original descriptions, clean normalized merchant or recipient person names, and positive numeric amounts.
2. NEVER merge, collapse, or skip repeated or identical transactions—if the same person or merchant was paid the exact same amount multiple times (even on the same day), output a separate transaction entry for EVERY line item.
3. For peer-to-peer transfers (NIP, OPay, PalmPay, Kuda, Moniepoint, Zelle, Venmo, Cash App, PayPal, bank transfers, wires), set merchant to the full recipient/sender person name when present.
4. Detect currency accurately (default NGN for Nigerian Naira ₦ or Nigerian banks, else USD, EUR, GBP, CAD if explicitly shown).
5. Extract openingBalance, closingBalance, reportedInflows, and reportedOutflows if shown on the statement.
6. Classify each transaction into the standard categories and mark recurring charges (subscriptions, rent, salaries, utilities) with isRecurring=true.
7. Flag suspicious items in flagReason: duplicate charges, unexpected bank/SMS/EMTL/stamp-duty/FX/overdraft fees, unusually large outflows, or unexplained transfers.
8. Provide clear forensic audit findings referencing exact transaction indices (0-based) in relatedIndices.`;

  const textContent =
    params.mimeType === 'application/pdf'
      ? ''
      : Buffer.from(params.base64Data, 'base64')
          .toString('utf8')
          .replace(/^\uFEFF/, '')
          .slice(0, 180_000);

  const parts =
    params.mimeType === 'application/pdf'
      ? [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: params.base64Data,
            },
          },
          { text: promptText },
        ]
      : [
          {
            text: `${promptText}\n\n--- STATEMENT CONTENT ---\n${textContent}`,
          },
        ];

  const response = await generateContentWithRetry(ai, {
    contents: { parts },
    config: {
      systemInstruction:
        'You are a precision financial statement auditor. Return strictly valid JSON matching the schema. Never fabricate transactions that are not present in the source document.',
      responseMimeType: 'application/json',
      responseSchema: buildStatementSchema(),
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
    },
  });

  const parsed = safeParseAuditJson(response.text);
  return finalizeAuditResult(parsed, {
    fileName: params.fileName,
    docSource: isEmailFile ? 'gmail_alerts' : params.sourceType,
    txSource: isEmailFile ? 'gmail' : 'pdf',
  });
}

export async function runAnalystQuestion(params: {
  question: string;
  summaryContext: unknown;
}): Promise<{ answer: string }> {
  const serializedContext = JSON.stringify(params.summaryContext ?? {});
  if (serializedContext.length > 1_800_000) {
    throw new Error('CONTEXT_TOO_LARGE');
  }

  const ai = getGenAIClient();
  const response = await generateContentWithRetry(ai, {
    contents: `AUDIT DATA CONTEXT (JSON):
${serializedContext}

USER QUESTION:
${params.question.trim().slice(0, 1200)}`,
    config: {
      systemInstruction:
        'You are Meridian, a senior forensic financial auditor and cashflow analyst. Answer the user question concisely and accurately using ONLY the provided audited ledger, metrics, documents, and findings. Always cite exact currency figures, dates, and merchant names where available. If the data does not contain enough information to answer a specific detail, state that clearly without guessing.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return {
    answer: (response.text ?? 'Unable to generate an analyst response.').trim(),
  };
}

export function issueVisitorCookies(params: {
  cookieHeader?: string;
  isHttps: boolean;
}) {
  const rawCookieHeader = params.cookieHeader ?? '';
  const cookies: Record<string, string> = {};
  for (const pair of rawCookieHeader.split(';')) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (name && val) {
      try {
        cookies[name] = decodeURIComponent(val);
      } catch {
        cookies[name] = val;
      }
    }
  }

  const existingVid = cookies.meridian_vid;
  const existingSid = cookies.meridian_sid;
  const vidValid =
    typeof existingVid === 'string' &&
    /^v_[a-zA-Z0-9_-]{16,48}$/.test(existingVid);
  const sidValid =
    typeof existingSid === 'string' &&
    /^s_[a-zA-Z0-9_-]{16,48}$/.test(existingSid);

  const visitorId = vidValid
    ? existingVid
    : `v_${crypto.randomUUID().replace(/-/g, '')}`;
  const sessionId = sidValid
    ? existingSid
    : `s_${crypto.randomUUID().replace(/-/g, '')}`;

  const cookieFlags = params.isHttps
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';

  return {
    setCookieHeaders: [
      `meridian_vid=${encodeURIComponent(visitorId)}; Max-Age=31536000; ${cookieFlags}`,
      `meridian_sid=${encodeURIComponent(sessionId)}; Max-Age=1800; ${cookieFlags}`,
    ],
    payload: {
      visitorId,
      sessionId,
      isNewVisitor: !vidValid,
      isNewSession: !sidValid,
      cookieMode: 'httpOnly' as const,
    },
  };
}
