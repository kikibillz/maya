import React, { useState } from 'react';
import { Send, Loader2 } from 'lucide-react';
import type {
  AnalystInquiryMessage,
  AuditFinding,
  AuditTransaction,
  StatementDocument,
} from '../types/audit';
import type { AuditMetricsSummary } from '../lib/auditAnalytics';
import {
  BITMOJI_PERSONAS,
  BitmojiAvatar,
  type BitmojiPersonaId,
} from './BitmojiCoach';

interface AnalystInquiryViewProps {
  metrics: AuditMetricsSummary;
  documents: StatementDocument[];
  findings: AuditFinding[];
  transactions: AuditTransaction[];
  coachPersona?: BitmojiPersonaId;
}

const PRESET_QUESTIONS = [
  'Where can I save $100+ per month based on these statements?',
  'Which subscriptions increased in price or seem underused?',
  'List all bank fees, ATM surcharges, and duplicate charges.',
  'How does my monthly spending pace compare to my take-home pay?',
];

export const AnalystInquiryView: React.FC<AnalystInquiryViewProps> = ({
  metrics,
  documents,
  findings,
  transactions,
  coachPersona = 'maya',
}) => {
  const [messages, setMessages] = useState<AnalystInquiryMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const personaMeta =
    BITMOJI_PERSONAS.find((p) => p.id === coachPersona) ?? BITMOJI_PERSONAS[0];

  const askAnalyst = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;

    const userMsg: AnalystInquiryMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    setError(null);

    try {
      const summaryContext = {
        currency: metrics.primaryCurrency,
        totals: {
          inflows: metrics.totalInflows,
          outflows: metrics.totalOutflows,
          netCashflow: metrics.netCashflow,
          savingsRatePct: metrics.savingsRatePct,
          totalBankFees: metrics.totalFees,
          recurringExpenses: metrics.recurringTotal,
          recoverableSavings: metrics.recoverableSavings,
        },
        subscriptions: metrics.subscriptions,
        categoryBreakdown: metrics.categoryBreakdown,
        monthlyCashflow: metrics.monthlyBuckets,
        topMerchants: metrics.topMerchants,
        documents: documents.map((d) => ({
          fileName: d.fileName,
          bankName: d.bankName,
          periodLabel: d.periodLabel,
          openingBalance: d.openingBalance,
          closingBalance: d.closingBalance,
          reconciled: d.reconciled,
          reconciliationDelta: d.reconciliationDelta,
          executiveSummary: d.executiveSummary,
        })),
        findings: findings.map((f) => ({
          severity: f.severity,
          kind: f.kind,
          title: f.title,
          detail: f.detail,
          impactAmount: f.impactAmount,
        })),
        transactionsSample: transactions.slice(0, 120).map((t) => ({
          date: t.date,
          merchant: t.merchant,
          category: t.category,
          type: t.type,
          amount: t.amount,
          flagReason: t.flagReason,
          isRecurring: t.isRecurring,
          matchedReceiptSubject: t.matchedReceipt?.subject ?? null,
        })),
      };

      const res = await fetch('/api/audit/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, summaryContext }),
      });

      const rawText = await res.text();
      let data: { answer?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = {
          error: res.ok
            ? 'Invalid response format.'
            : `Server error (${res.status}). Please retry.`,
        };
      }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get analyst response.');
      }

      const analystMsg: AnalystInquiryMessage = {
        id: `a-${Date.now()}`,
        role: 'analyst',
        content: data.answer || 'No response received.',
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, analystMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete analyst inquiry.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Ask {personaMeta.name} · Money Analyst & Cashflow Brief
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Ask questions grounded strictly in your uploaded statements and matched Gmail receipts
        </p>
      </div>

      {/* Executive Summaries per Source */}
      {documents.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Statement Summaries
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {documents.map((doc) => (
              <div key={doc.id} className="py-3 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {doc.bankName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{doc.periodLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {doc.transactionCount} transactions
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {doc.executiveSummary}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Interactive Inquiry Box */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Quick Questions
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {PRESET_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={isLoading || transactions.length === 0}
                onClick={() => void askAnalyst(q)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-h-[260px] max-h-[440px] flex-col gap-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center justify-center gap-3 text-center">
              <BitmojiAvatar
                persona={coachPersona}
                mood="welcome"
                size="xl"
                alt={`${personaMeta.name} ready to answer financial questions`}
              />
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Hi! I&apos;m {personaMeta.name}, your personal money auditor
                </p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Pick a quick question above or ask about savings opportunities, hidden fees, or recurring subscriptions.
                </p>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${
                  msg.role === 'user' ? 'justify-end' : 'items-start justify-start'
                }`}
              >
                {msg.role === 'analyst' && (
                  <BitmojiAvatar
                    persona={coachPersona}
                    mood="welcome"
                    size="sm"
                    alt={personaMeta.name}
                    className="mt-4"
                  />
                )}
                <div
                  className={`flex flex-col gap-1 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {msg.role === 'user' ? 'You' : `${personaMeta.name} · Meridian Analyst`}
                    </span>
                    <span>{msg.timestamp}</span>
                  </div>
                  <div
                    className={`max-w-3xl whitespace-pre-wrap rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
              <BitmojiAvatar persona={coachPersona} mood="detective" size="sm" />
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700 dark:text-blue-400" />
              {personaMeta.name} is reviewing your transactions & receipts...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askAnalyst(input);
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-800"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isLoading || transactions.length === 0}
            placeholder={
              transactions.length === 0
                ? 'Load sample audit, upload a PDF, or scan Gmail first...'
                : `Ask ${personaMeta.name} about your money, fees, or subscriptions...`
            }
            aria-label="Ask financial analyst"
            className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim() || transactions.length === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </form>
      </section>
    </div>
  );
};
