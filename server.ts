import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

const VALID_CATEGORIES = [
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

type ValidCategory = (typeof VALID_CATEGORIES)[number];

interface RawExtractedTx {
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

interface RawExtractedFinding {
  severity?: string;
  kind?: string;
  title?: string;
  detail?: string;
  impactAmount?: number | null;
  relatedIndices?: number[];
}

interface RawAuditPayload {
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

function getGenAIClient(): GoogleGenAI {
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

async function generateContentWithRetry(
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

function safeParseAuditJson(rawText: string | undefined): RawAuditPayload {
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
    throw new Error('Could not parse structured audit output from AI response. Please try again.');
  }
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const msg = extractErrorMessage(err);
  if (raw === 'MISSING_API_KEY') {
    return {
      status: 400,
      message:
        'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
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
        'Gemini API key was rejected or lacks permission. Verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || msg.toLowerCase().includes('high demand')) {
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
        'Gemini rate limit or quota reached. Wait a moment and retry, or check quota in Settings > Secrets.',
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
  if (!raw) return 'USD';
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (cleaned.length === 3) return cleaned;
  if (raw.includes('₦') || raw.toUpperCase().includes('NGN')) return 'NGN';
  if (raw.includes('£') || raw.toUpperCase().includes('GBP')) return 'GBP';
  if (raw.includes('€') || raw.toUpperCase().includes('EUR')) return 'EUR';
  return 'USD';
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
        description: 'Last 4 digits or masked account identifier if visible, else empty string.',
      },
      periodLabel: {
        type: Type.STRING,
        description: 'Statement period such as "Nov 1 – Nov 30, 2026".',
      },
      currency: {
        type: Type.STRING,
        description: '3-letter ISO currency code (e.g., USD, NGN, EUR, GBP).',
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
        description: 'Total credits/deposits printed in statement summary if available, else null.',
        nullable: true,
      },
      reportedOutflows: {
        type: Type.NUMBER,
        description: 'Total debits/withdrawals printed in statement summary if available, else null.',
        nullable: true,
      },
      executiveSummary: {
        type: Type.STRING,
        description: 'Concise 2-3 sentence forensic auditor overview of cashflow health, anomalies, and reconciliation.',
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
                'Short audit flag reason if suspicious, duplicate, unexpected fee, or outlier (e.g. "Potential duplicate debit", "Unexpected bank fee"), else null.',
              nullable: true,
            },
            isRecurring: {
              type: Type.BOOLEAN,
              description: 'True if this appears to be a recurring subscription, rent, utility, or payroll.',
            },
            emailIndex: {
              type: Type.INTEGER,
              description: 'For Gmail scans only: 1-based EMAIL # index from which this transaction was extracted, else null.',
              nullable: true,
            },
          },
          required: ['date', 'description', 'merchant', 'category', 'type', 'amount', 'isRecurring'],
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
              description: 'One of: duplicate, fee, anomaly, subscription, reconciliation, cashflow',
            },
            title: {
              type: Type.STRING,
              description: 'Short clear finding headline.',
            },
            detail: {
              type: Type.STRING,
              description: 'Concrete evidence-backed audit explanation citing amounts and dates.',
            },
            impactAmount: {
              type: Type.NUMBER,
              description: 'Monetary impact if applicable, else null.',
              nullable: true,
            },
            relatedIndices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
              description: '0-based indices into the transactions array related to this finding.',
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
    emailPayloads?: Array<{
      subject: string;
      from: string;
      date: string;
      snippet: string;
    }>;
  }
) {
  const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const currency = normalizeCurrency(raw.currency);

  const transactions = (raw.transactions ?? [])
    .filter((tx) => typeof tx.amount === 'number' && Number.isFinite(tx.amount) && tx.amount > 0)
    .map((tx, idx) => {
      const txType: 'credit' | 'debit' =
        String(tx.type).toLowerCase() === 'credit' ? 'credit' : 'debit';
      const cleanedDate = /^\d{4}-\d{2}-\d{2}/.test(String(tx.date ?? ''))
        ? String(tx.date).slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      let matchedReceipt: {
        subject: string;
        from: string;
        date: string;
        summary: string;
      } | null = null;
      if (
        meta.emailPayloads &&
        typeof tx.emailIndex === 'number' &&
        Number.isInteger(tx.emailIndex) &&
        tx.emailIndex >= 1 &&
        tx.emailIndex <= meta.emailPayloads.length
      ) {
        const srcEmail = meta.emailPayloads[tx.emailIndex - 1];
        matchedReceipt = {
          subject: srcEmail.subject,
          from: srcEmail.from,
          date: cleanedDate,
          summary: srcEmail.snippet || String(tx.description ?? '').trim(),
        };
      }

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
        matchedReceipt,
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
      f.severity === 'critical' || f.severity === 'warning' ? f.severity : 'nominal';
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

  // Deterministic duplicate debit check
  const seenDebits = new Map<string, number>();
  const duplicatePairs: Array<[number, number]> = [];
  for (let i = 0; i < transactions.length; i += 1) {
    const tx = transactions[i];
    if (tx.type !== 'debit') continue;
    const key = `${tx.date}|${tx.amount.toFixed(2)}|${tx.merchant.toLowerCase().slice(0, 18)}`;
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
      title: `${duplicatePairs.length} potential duplicate charge${duplicatePairs.length > 1 ? 's' : ''} detected`,
      detail: `Identical debit amounts to the same merchant on the same date were found during ledger verification.`,
      impactAmount: totalImpact,
      currency,
      relatedTransactionIds: relatedIds,
    });
  }

  // Deterministic balance reconciliation check for statements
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
        detail: `Opening balance (${openingBalance.toFixed(2)}) plus extracted net cashflow differs from printed closing balance (${closingBalance.toFixed(2)}) by ${Math.abs(reconciliationDelta).toFixed(2)} ${currency}. Some line items or multi-page subtotals may differ.`,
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
      typeof raw.reportedOutflows === 'number' && Number.isFinite(raw.reportedOutflows)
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
        `Audited ${transactions.length} transactions across ${raw.periodLabel || meta.fileName}.`
    ).trim(),
  };

  return { document, transactions, findings };
}

async function runStatementAudit(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  sourceType: 'pdf_upload' | 'gmail_attachment';
}) {
  const ai = getGenAIClient();
  const isEmailFile =
    params.fileName.toLowerCase().endsWith('.eml') ||
    params.fileName.toLowerCase().includes('email') ||
    params.mimeType === 'text/plain';

  const promptText = isEmailFile
    ? `You are a Forensic Financial Auditor & Cashflow Analyst.
Analyze the attached bank alert emails, transaction receipts, or text ledger (${params.fileName}) and extract ALL confirmed financial transactions.
Rules:
1. Extract every real credit or debit transaction with exact ISO dates (YYYY-MM-DD), original descriptions/subjects, clean normalized merchant names, and positive numeric amounts. Ignore marketing/OTP messages.
2. Detect currency accurately (e.g., USD, NGN, EUR, GBP, CAD).
3. Set bankName to the detected institution or "Email Alerts & Receipts", and periodLabel to the date range of extracted transactions.
4. Classify each transaction into standard categories and mark recurring charges (subscriptions, rent, salaries, utilities) with isRecurring=true.
5. Flag suspicious items in flagReason: duplicate charges, unexpected bank/FX/overdraft fees, unusually large outflows, or price increases.
6. Provide clear audit findings referencing exact transaction indices (0-based) in relatedIndices.`
    : `You are a Certified Forensic Financial Auditor & Cashflow Analyst.
Analyze the attached bank statement (${params.fileName}) thoroughly and extract ALL transactions accurately.
Rules:
1. Extract every credit and debit line item with exact ISO dates (YYYY-MM-DD), original descriptions, clean normalized merchant names, and positive numeric amounts.
2. Detect currency accurately (e.g., USD, NGN, EUR, GBP, CAD) from symbols or headers.
3. Extract openingBalance, closingBalance, reportedInflows, and reportedOutflows if shown on the statement.
4. Classify each transaction into the standard categories and mark recurring charges (subscriptions, rent, salaries, utilities) with isRecurring=true.
5. Flag suspicious items in flagReason: duplicate charges, unexpected bank/FX/overdraft fees, unusually large outflows, or unexplained transfers.
6. Provide clear forensic audit findings referencing exact transaction indices (0-based) in relatedIndices.`;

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
    docSource: params.sourceType,
    txSource: 'pdf',
  });
}

function decodeBase64UrlToUtf8(data: string): string {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

interface GmailPart {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPart[];
}

function extractEmailBodyAndAttachments(
  payload: GmailPart | undefined,
  meta: { messageId: string; subject: string; from: string; date: string }
) {
  let plainText = '';
  let htmlText = '';
  const attachments: Array<{
    messageId: string;
    attachmentId: string;
    fileName: string;
    subject: string;
    from: string;
    date: string;
    size: number;
  }> = [];

  function walk(part: GmailPart | undefined) {
    if (!part) return;
    const fileName = part.filename ?? '';
    if (
      fileName &&
      part.body?.attachmentId &&
      (fileName.toLowerCase().endsWith('.pdf') ||
        part.mimeType === 'application/pdf')
    ) {
      attachments.push({
        messageId: meta.messageId,
        attachmentId: part.body.attachmentId,
        fileName,
        subject: meta.subject,
        from: meta.from,
        date: meta.date,
        size: Number(part.body.size ?? 0),
      });
    }

    if (part.mimeType === 'text/plain' && part.body?.data) {
      plainText += `\n${decodeBase64UrlToUtf8(part.body.data)}`;
    } else if (part.mimeType === 'text/html' && part.body?.data) {
      htmlText += `\n${stripHtmlTags(decodeBase64UrlToUtf8(part.body.data))}`;
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(payload);
  const body = (plainText.trim() || htmlText.trim()).slice(0, 2800);
  return { body, attachments };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/audit/statement', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, base64Data, sourceType } = req.body ?? {};
      if (
        typeof fileName !== 'string' ||
        !fileName.trim() ||
        typeof base64Data !== 'string' ||
        !base64Data.trim()
      ) {
        res.status(400).json({ error: 'Valid fileName and base64Data are required.' });
        return;
      }

      const allowedTypes = ['application/pdf', 'text/csv', 'text/plain'];
      const safeMime =
        typeof mimeType === 'string' && allowedTypes.includes(mimeType)
          ? mimeType
          : 'application/pdf';

      if (base64Data.length > 28_000_000) {
        res.status(413).json({
          error: 'Statement file is too large. Maximum supported size is 20 MB.',
        });
        return;
      }

      const result = await runStatementAudit({
        fileName: fileName.trim().slice(0, 180),
        mimeType: safeMime,
        base64Data,
        sourceType:
          sourceType === 'gmail_attachment' ? 'gmail_attachment' : 'pdf_upload',
      });

      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/gmail/scan', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'Missing Gmail access token. Please sign in with Google first.',
        });
        return;
      }
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        res.status(401).json({ error: 'Invalid Gmail access token.' });
        return;
      }

      const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const defaultQuery =
        '(bank OR statement OR transaction OR debit OR credit OR alert OR receipt OR payment OR invoice OR transfer OR zelle OR venmo)';
      let effectiveQuery = rawQuery ? rawQuery.slice(0, 320) : defaultQuery;

      const rawYear = typeof req.body?.year === 'string' ? req.body.year.trim() : '';
      if (/^\d{4}$/.test(rawYear) && !/\b(after|before):/i.test(effectiveQuery)) {
        const y = Number(rawYear);
        effectiveQuery = `(${effectiveQuery}) after:${y}/01/01 before:${y + 1}/01/01`;
      }

      const requestedMax = Number(req.body?.maxResults ?? 40);
      const maxResults = Number.isFinite(requestedMax)
        ? Math.min(Math.max(Math.round(requestedMax), 1), 150)
        : 40;
      const combStatements = req.body?.combStatements !== false;

      const fetchPaginatedIds = async (
        searchQuery: string,
        cap: number
      ): Promise<Array<{ id: string }>> => {
        const collected: Array<{ id: string }> = [];
        let pageToken: string | undefined;
        let pageGuard = 0;

        while (collected.length < cap && pageGuard < 5) {
          pageGuard += 1;
          const pageLimit = Math.min(50, cap - collected.length);
          const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
          url.searchParams.set('q', searchQuery);
          url.searchParams.set('maxResults', String(pageLimit));
          if (pageToken) {
            url.searchParams.set('pageToken', pageToken);
          }

          const listRes = await fetch(url.toString(), {
            headers: { Authorization: `Bearer ${token}` },
          });

          if (listRes.status === 401) {
            throw Object.assign(
              new Error(
                'Gmail session expired. Please sign in with Google again to refresh access.'
              ),
              { httpStatus: 401 }
            );
          }
          if (listRes.status === 403) {
            const errBody = await listRes.text();
            const lowerErr = errBody.toLowerCase();
            if (lowerErr.includes('insufficient') || lowerErr.includes('scope')) {
              throw Object.assign(
                new Error(
                  'Gmail read permission was not checked on the Google consent screen. Sign in again and grant Gmail read access.'
                ),
                { httpStatus: 401 }
              );
            }
            throw Object.assign(
              new Error(
                'Google denied access to Gmail for this request. Verify the Gmail API is enabled and your account is permitted, or paste/upload bank emails instead.'
              ),
              { httpStatus: 403 }
            );
          }
          if (!listRes.ok) {
            const errBody = await listRes.text();
            throw Object.assign(
              new Error(
                `Gmail API request failed (${listRes.status}): ${errBody.slice(0, 200)}`
              ),
              { httpStatus: listRes.status }
            );
          }

          const listData = (await listRes.json()) as {
            messages?: Array<{ id: string }>;
            nextPageToken?: string;
          };
          const validIds = (listData.messages ?? []).filter((m) =>
            /^[A-Za-z0-9_-]+$/.test(m.id)
          );
          collected.push(...validIds);

          if (!listData.nextPageToken || validIds.length === 0) {
            break;
          }
          pageToken = listData.nextPageToken;
        }

        return collected;
      };

      let messageRefs: Array<{ id: string }> = [];
      try {
        messageRefs = await fetchPaginatedIds(effectiveQuery, maxResults);

        // Also sweep for attached PDF bank statements when combing all statements
        if (combStatements) {
          const yearSuffix =
            /^\d{4}$/.test(rawYear)
              ? ` after:${Number(rawYear)}/01/01 before:${Number(rawYear) + 1}/01/01`
              : '';
          const pdfStatementQuery = `has:attachment filename:pdf (statement OR bank OR estatement OR account OR invoice OR card)${yearSuffix}`;
          const pdfRefs = await fetchPaginatedIds(pdfStatementQuery, 50);
          const seenIds = new Set(messageRefs.map((m) => m.id));
          for (const ref of pdfRefs) {
            if (!seenIds.has(ref.id)) {
              seenIds.add(ref.id);
              messageRefs.push(ref);
            }
          }
        }
      } catch (gmailErr: unknown) {
        const status =
          typeof gmailErr === 'object' &&
          gmailErr !== null &&
          'httpStatus' in gmailErr
            ? Number((gmailErr as { httpStatus: unknown }).httpStatus)
            : 500;
        const msg =
          gmailErr instanceof Error ? gmailErr.message : 'Gmail API error.';
        res.status(status).json({ error: msg });
        return;
      }

      if (messageRefs.length === 0) {
        res.json({
          scannedCount: 0,
          matchedEmailCount: 0,
          document: null,
          transactions: [],
          findings: [],
          attachments: [],
        });
        return;
      }

      const emailPayloads: Array<{
        id: string;
        subject: string;
        from: string;
        date: string;
        snippet: string;
        body: string;
      }> = [];
      const discoveredAttachments: Array<{
        messageId: string;
        attachmentId: string;
        fileName: string;
        subject: string;
        from: string;
        date: string;
        size: number;
      }> = [];
      const seenAttKeys = new Set<string>();

      // Fetch message details in controlled batches of 10
      for (let i = 0; i < messageRefs.length; i += 10) {
        const batch = messageRefs.slice(i, i + 10);
        const fetched = await Promise.all(
          batch.map(async (ref) => {
            const msgRes = await fetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (!msgRes.ok) return null;
            return msgRes.json();
          })
        );

        for (const msg of fetched) {
          if (!msg || !msg.id) continue;
          const headers: Array<{ name: string; value: string }> =
            msg.payload?.headers ?? [];
          const getHeader = (name: string) =>
            headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ??
            '';
          const subject = getHeader('Subject') || '(No Subject)';
          const from = getHeader('From') || 'Unknown Sender';
          const date = getHeader('Date') || '';

          const extracted = extractEmailBodyAndAttachments(msg.payload, {
            messageId: msg.id,
            subject,
            from,
            date,
          });
          for (const att of extracted.attachments) {
            const k = `${att.messageId}:${att.attachmentId}`;
            if (!seenAttKeys.has(k)) {
              seenAttKeys.add(k);
              discoveredAttachments.push(att);
            }
          }

          emailPayloads.push({
            id: msg.id,
            subject,
            from,
            date,
            snippet: String(msg.snippet ?? ''),
            body: extracted.body || String(msg.snippet ?? ''),
          });
        }
      }

      if (emailPayloads.length === 0) {
        res.json({
          scannedCount: 0,
          matchedEmailCount: 0,
          document: null,
          transactions: [],
          findings: [],
          attachments: [],
        });
        return;
      }

      const ai = getGenAIClient();
      const CHUNK_SIZE = 35;
      const mergedTransactions: RawExtractedTx[] = [];
      const mergedFindings: RawExtractedFinding[] = [];
      let detectedCurrency = 'USD';
      let detectedBankName = 'Gmail Inbox Alerts';
      let detectedPeriod = 'Audited Period';
      const summaries: string[] = [];

      for (let startIdx = 0; startIdx < emailPayloads.length; startIdx += CHUNK_SIZE) {
        const chunk = emailPayloads.slice(startIdx, startIdx + CHUNK_SIZE);
        const digest = chunk
          .map(
            (e, idx) =>
              `[EMAIL #${startIdx + idx + 1}]\nFrom: ${e.from}\nDate: ${e.date}\nSubject: ${e.subject}\nContent: ${e.body}`
          )
          .join('\n\n---\n\n');

        const response = await generateContentWithRetry(ai, {
          contents: `You are a Forensic Financial Auditor analyzing emails ${startIdx + 1}–${startIdx + chunk.length} from a user's Gmail inbox.
Extract ONLY real, confirmed financial transactions (bank debit/credit alerts, card charge receipts, Zelle/Venmo/wire/transfer confirmations, salary/invoice payments, subscription renewals, bank fee notices).
IGNORE promotional emails, newsletters, marketing offers, OTP login codes, or failed/unconfirmed quotes.
For each confirmed transaction:
- Convert Date to ISO YYYY-MM-DD
- Include clean merchant or recipient/sender person name and original concise description/subject
- Detect the primary currency accurately
- Flag suspicious charges, duplicate alerts, unexpected fees, or recurring subscriptions
- Set emailIndex to the exact [EMAIL #N] number shown above from which the transaction came
- Populate bankName as "Gmail Inbox Alerts" (or primary detected bank if all from one bank) and periodLabel as the date span of extracted transactions.

EMAILS TO AUDIT:
${digest}`,
          config: {
            systemInstruction:
              'Extract only genuine, verifiable financial transactions from email alerts and receipts. Return strictly valid JSON matching the schema.',
            responseMimeType: 'application/json',
            responseSchema: buildStatementSchema(),
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        });

        const parsed = safeParseAuditJson(response.text);
        if (parsed.currency) detectedCurrency = parsed.currency;
        if (parsed.bankName && parsed.bankName !== 'Financial Institution') {
          detectedBankName = parsed.bankName;
        }
        if (parsed.periodLabel) detectedPeriod = parsed.periodLabel;
        if (parsed.executiveSummary) summaries.push(parsed.executiveSummary);

        const txOffset = mergedTransactions.length;
        const chunkTxs = Array.isArray(parsed.transactions) ? parsed.transactions : [];
        mergedTransactions.push(...chunkTxs);

        const chunkFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
        for (const f of chunkFindings) {
          mergedFindings.push({
            ...f,
            relatedIndices: (f.relatedIndices ?? []).map((i) => i + txOffset),
          });
        }
      }

      const yearLabel = /^\d{4}$/.test(rawYear) ? ` (${rawYear})` : '';
      const finalized = finalizeAuditResult(
        {
          bankName: detectedBankName,
          periodLabel: yearLabel ? `${rawYear} Inbox Scan` : detectedPeriod,
          currency: detectedCurrency,
          executiveSummary:
            summaries[0] ||
            `Combed ${emailPayloads.length} emails${yearLabel} and found ${discoveredAttachments.length} PDF statement attachments.`,
          transactions: mergedTransactions,
          findings: mergedFindings,
        },
        {
          fileName: `Gmail Inbox Scan${yearLabel} (${emailPayloads.length} emails)`,
          docSource: 'gmail_alerts',
          txSource: 'gmail',
          emailPayloads,
        }
      );

      res.json({
        scannedCount: emailPayloads.length,
        matchedEmailCount: emailPayloads.length,
        document: finalized.transactions.length > 0 ? finalized.document : null,
        transactions: finalized.transactions,
        findings: finalized.findings,
        attachments: discoveredAttachments,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/gmail/audit-attachment', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'Missing Gmail access token. Please sign in with Google first.',
        });
        return;
      }
      const token = authHeader.slice('Bearer '.length).trim();
      const { messageId, attachmentId, fileName } = req.body ?? {};

      if (
        typeof messageId !== 'string' ||
        !/^[A-Za-z0-9_-]+$/.test(messageId) ||
        typeof attachmentId !== 'string' ||
        !/^[A-Za-z0-9_-]+$/.test(attachmentId)
      ) {
        res.status(400).json({ error: 'Invalid Gmail messageId or attachmentId.' });
        return;
      }

      const attRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/attachments/${attachmentId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (attRes.status === 401 || attRes.status === 403) {
        res.status(401).json({
          error: 'Gmail session expired. Please sign in with Google again.',
        });
        return;
      }
      if (!attRes.ok) {
        res.status(attRes.status).json({
          error: `Could not download attachment from Gmail (${attRes.status}).`,
        });
        return;
      }

      const attJson = (await attRes.json()) as { data?: string };
      if (!attJson.data) {
        res.status(404).json({ error: 'Attachment payload is empty.' });
        return;
      }

      const standardBase64 = attJson.data.replace(/-/g, '+').replace(/_/g, '/');
      const result = await runStatementAudit({
        fileName:
          typeof fileName === 'string' && fileName.trim()
            ? fileName.trim().slice(0, 180)
            : 'gmail-statement.pdf',
        mimeType: 'application/pdf',
        base64Data: standardBase64,
        sourceType: 'gmail_attachment',
      });

      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/audit/ask', async (req: Request, res: Response) => {
    try {
      const { question, summaryContext } = req.body ?? {};
      if (typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Question cannot be empty.' });
        return;
      }

      const ai = getGenAIClient();
      const response = await generateContentWithRetry(ai, {
        contents: `AUDIT DATA CONTEXT (JSON):
${JSON.stringify(summaryContext ?? {}, null, 2)}

USER QUESTION:
${question.trim().slice(0, 1200)}`,
        config: {
          systemInstruction:
            'You are Meridian, a senior forensic financial auditor and cashflow analyst. Answer the user question concisely and accurately using ONLY the provided audited ledger, metrics, documents, and findings. Always cite exact currency figures, dates, and merchant names where available. If the data does not contain enough information to answer a specific detail, state that clearly without guessing.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        answer: (response.text ?? 'Unable to generate an analyst response.').trim(),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Audit server listening on port ${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Meridian Audit server:', err);
  process.exit(1);
});
