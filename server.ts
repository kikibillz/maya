import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createIpRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  label: string;
}) {
  const buckets = new Map<string, number[]>();

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [ip, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(ip);
      else buckets.set(ip, fresh);
    }
  }, 5 * 60 * 1000);
  cleanup.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (buckets.get(ip) ?? []).filter((t) => t > cutoff);

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + options.windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many ${options.label} requests from this device. Please wait ${retryAfterSec}s and try again.`,
      });
      return;
    }

    recent.push(now);
    buckets.set(ip, recent);
    next();
  };
}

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
  if (!raw) return 'NGN';
  if (raw.includes('₦') || raw.toUpperCase().includes('NAIRA') || raw.toUpperCase().includes('NGN')) {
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
        description: 'Last 4 digits or masked account identifier if visible, else empty string.',
      },
      periodLabel: {
        type: Type.STRING,
        description: 'Statement period such as "Nov 1 – Nov 30, 2026".',
      },
      currency: {
        type: Type.STRING,
        description: '3-letter ISO currency code (default NGN for Nigerian Naira, or USD, EUR, GBP if explicitly printed).',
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

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Safe security headers compatible with iframe embedding and external Google Fonts
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  const statementRateLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    label: 'statement audit',
  });

  const askRateLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 45,
    label: 'analyst inquiry',
  });

  const visitorCookieLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 120,
    label: 'visitor session',
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
      aiConfigured,
      statelessMultiUser: true,
    });
  });

  app.post(
    '/api/track/visitor-cookie',
    visitorCookieLimiter,
    (req: Request, res: Response) => {
      const origin = req.headers.origin;
      const expectedHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0].trim()
          : undefined) || req.headers.host;
      const customHeader = req.headers['x-requested-with'];

      if (origin && expectedHost) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== expectedHost && customHeader !== 'MeridianAudit') {
            res.status(403).json({ error: 'Forbidden request origin.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid request origin.' });
          return;
        }
      } else if (customHeader !== 'MeridianAudit') {
        res.status(403).json({ error: 'Missing required request header.' });
        return;
      }

      const rawCookieHeader = req.headers.cookie ?? '';
      const cookies: Record<string, string> = {};
      for (const pair of rawCookieHeader.split(';')) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const name = pair.slice(0, eqIdx).trim();
        const val = pair.slice(eqIdx + 1).trim();
        if (name && val) {
          cookies[name] = decodeURIComponent(val);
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

      const isHttps =
        req.secure || req.headers['x-forwarded-proto'] === 'https';
      const cookieFlags = isHttps
        ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
        : 'Path=/; HttpOnly; SameSite=Lax';

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Set-Cookie', [
        `meridian_vid=${encodeURIComponent(visitorId)}; Max-Age=31536000; ${cookieFlags}`,
        `meridian_sid=${encodeURIComponent(sessionId)}; Max-Age=1800; ${cookieFlags}`,
      ]);

      res.json({
        visitorId,
        sessionId,
        isNewVisitor: !vidValid,
        isNewSession: !sidValid,
        cookieMode: 'httpOnly',
      });
    }
  );

  app.post(
    '/api/audit/statement',
    statementRateLimiter,
    async (req: Request, res: Response) => {
      try {
        const { fileName, mimeType, base64Data, sourceType } = req.body ?? {};
        if (
          typeof fileName !== 'string' ||
          !fileName.trim() ||
          typeof base64Data !== 'string' ||
          !base64Data.trim()
        ) {
          res
            .status(400)
            .json({ error: 'Valid fileName and base64Data are required.' });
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
    }
  );

  app.post('/api/audit/ask', askRateLimiter, async (req: Request, res: Response) => {
    try {
      const { question, summaryContext } = req.body ?? {};
      if (typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Question cannot be empty.' });
        return;
      }

      const serializedContext = JSON.stringify(summaryContext ?? {});
      if (serializedContext.length > 1_800_000) {
        res.status(413).json({
          error:
            'Summary context is too large for a single inquiry. Filter by year and retry.',
        });
        return;
      }

      const ai = getGenAIClient();
      const response = await generateContentWithRetry(ai, {
        contents: `AUDIT DATA CONTEXT (JSON):
${serializedContext}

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

  // Never fall through to SPA HTML on unknown /api/* routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Ensure JSON parse errors or oversized uploads on /api/* always return JSON
  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      next: NextFunction
    ): void => {
      if (!err) {
        next();
        return;
      }
      const errObj = err as { type?: string; status?: number; message?: string };
      if (req.path.startsWith('/api')) {
        if (errObj.type === 'entity.too.large' || errObj.status === 413) {
          res.status(413).json({
            error:
              'Request payload is too large. Keep statements under 20 MB per upload.',
          });
          return;
        }
        if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
          res.status(400).json({ error: 'Invalid JSON request payload.' });
          return;
        }
        res.status(errObj.status && errObj.status >= 400 ? errObj.status : 500).json({
          error: errObj.message || 'Unexpected server error.',
        });
        return;
      }
      next(err);
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.resolve(distDir, 'index.html');
    app.use(
      '/assets',
      express.static(path.resolve(distDir, 'assets'), {
        maxAge: '7d',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res
          .status(503)
          .send('Application bundle is not built yet. Run npm run build first.');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Audit server listening on port ${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Meridian Audit server...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

createServer().catch((err) => {
  console.error('Failed to start Meridian Audit server:', err);
  process.exit(1);
});
