import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Repeat,
  Scale,
  Sparkles,
  Trash2,
  TrendingUp,
  MailCheck,
  MessageSquareText,
  ArrowRight,
  Search,
  UserCheck,
  Calendar,
  X,
} from 'lucide-react';
import type {
  AuditFinding,
  AuditTransaction,
  StatementDocument,
  TransactionCategory,
} from '../types/audit';
import type { AuditMetricsSummary } from '../lib/auditAnalytics';
import {
  computeRecipientBreakdown,
  formatCurrency,
} from '../lib/auditAnalytics';
import { CashflowChart } from './CashflowChart';
import {
  BITMOJI_PERSONAS,
  BitmojiAvatar,
  BitmojiSticker,
  type BitmojiPersonaId,
} from './BitmojiCoach';

interface OverviewViewProps {
  metrics: AuditMetricsSummary;
  documents: StatementDocument[];
  findings: AuditFinding[];
  transactions: AuditTransaction[];
  availableYears: string[];
  selectedYear: string;
  onSelectYear: (year: string) => void;
  privacyBlurred: boolean;
  coachPersona?: BitmojiPersonaId;
  onSelectCategory: (category: TransactionCategory) => void;
  onSearchRecipientInLedger: (query: string) => void;
  onInspectFinding: (finding: AuditFinding) => void;
  onOpenFindingsTab: () => void;
  onOpenInquiryTab: () => void;
  onRemoveDocument: (docId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  metrics,
  documents,
  findings,
  transactions,
  availableYears,
  selectedYear,
  onSelectYear,
  privacyBlurred,
  coachPersona = 'maya',
  onSelectCategory,
  onSearchRecipientInLedger,
  onInspectFinding,
  onOpenFindingsTab,
  onOpenInquiryTab,
  onRemoveDocument,
}) => {
  const [recipientQuery, setRecipientQuery] = useState('');
  const cur = metrics.primaryCurrency;
  const topFindings = findings.slice(0, 4);
  const blur = privacyBlurred ? 'privacy-blur' : '';

  const personaMeta =
    BITMOJI_PERSONAS.find((p) => p.id === coachPersona) ?? BITMOJI_PERSONAS[0];

  const recipientSummary = useMemo(
    () => computeRecipientBreakdown(transactions, recipientQuery),
    [transactions, recipientQuery]
  );

  const triageStats = useMemo(() => {
    const actionable = findings.filter((f) => f.severity !== 'nominal');
    const resolved = actionable.filter(
      (f) => (f.reviewStatus ?? 'pending') !== 'pending'
    );
    const pct =
      actionable.length > 0
        ? Math.round((resolved.length / actionable.length) * 100)
        : 100;
    return {
      actionableCount: actionable.length,
      resolvedCount: resolved.length,
      pct,
    };
  }, [findings]);

  const coachMood =
    metrics.pendingReviewCount > 0 ? 'detective' : 'celebrate';

  const periodTag = selectedYear === 'all' ? 'All Years' : `Year ${selectedYear}`;

  const coachHeadline =
    metrics.pendingReviewCount > 0
      ? `${personaMeta.name} spotted ${metrics.pendingReviewCount} item${
          metrics.pendingReviewCount === 1 ? '' : 's'
        } to check (${periodTag})`
      : metrics.netCashflow >= 0
      ? `${personaMeta.name} says your money pulse looks healthy (${periodTag})`
      : `${personaMeta.name} finished auditing your cashflow (${periodTag})`;

  const coachSubtext =
    metrics.pendingReviewCount > 0
      ? `Up to ${formatCurrency(
          metrics.recoverableSavings,
          cur
        )} in duplicate debits, avoidable fees, or subscription hikes can be reviewed in under a minute.`
      : `All flagged items are triaged, with ${metrics.matchedReceiptsCount} email receipt${
          metrics.matchedReceiptsCount === 1 ? '' : 's'
        } verified against your ledger.`;

  return (
    <div className="flex flex-col gap-6">
      {/* Year Selector & Scope Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
          <Calendar className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          <span>Statement & Email Timeframe</span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {transactions.length} txns in view
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => onSelectYear('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedYear === 'all'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            All Years
          </button>
          {availableYears.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => onSelectYear(year)}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                selectedYear === year
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {year}
            </button>
          ))}
        </div>
      </section>

      {/* Bitmoji Financial Coach Reaction Card */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-4 sm:items-center">
          <BitmojiAvatar
            mood={coachMood}
            size="lg"
            alt={`${personaMeta.name} bitmoji financial coach`}
          />
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {personaMeta.name} · {personaMeta.role}
              </span>
              {triageStats.actionableCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {triageStats.resolvedCount}/{triageStats.actionableCount} alerts triaged
                  </span>
                </>
              )}
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {coachHeadline}
            </h2>
            <p className={`max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400 ${blur}`}>
              {coachSubtext}
            </p>
            {triageStats.actionableCount > 0 && (
              <div className="mt-1.5 flex max-w-sm items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      triageStats.pct === 100
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-blue-700 dark:bg-blue-500'
                    }`}
                    style={{ width: `${Math.max(4, triageStats.pct)}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {triageStats.pct}%
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {metrics.pendingReviewCount > 0 && (
            <button
              type="button"
              onClick={onOpenFindingsTab}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              Review {metrics.pendingReviewCount} Alert
              {metrics.pendingReviewCount === 1 ? '' : 's'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenInquiryTab}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            Ask {personaMeta.name}
          </button>
        </div>
      </section>

      {/* Consumer KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Money In</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
          >
            {formatCurrency(metrics.totalInflows, cur)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across {documents.length} connected source{documents.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Money Out</span>
            <ArrowUpRight className="h-4 w-4 text-slate-700 dark:text-slate-300" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
          >
            {formatCurrency(metrics.totalOutflows, cur)}
          </p>
          <p
            className={`mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums ${blur}`}
          >
            Fees: {formatCurrency(metrics.totalFees, cur)} · Bills: {formatCurrency(metrics.recurringTotal, cur)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Net Saved</span>
            <Scale className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${blur} ${
              metrics.netCashflow >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {metrics.netCashflow >= 0 ? '+' : ''}
            {formatCurrency(metrics.netCashflow, cur)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {metrics.savingsRatePct !== null
              ? `Savings rate: ${metrics.savingsRatePct.toFixed(1)}% of income`
              : 'Add payroll inflows to track rate'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Potential Savings Found</span>
            <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight text-amber-700 dark:text-amber-400 tabular-nums ${blur}`}
          >
            {formatCurrency(metrics.recoverableSavings, cur)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {metrics.pendingReviewCount} item{metrics.pendingReviewCount === 1 ? '' : 's'} to review · {metrics.matchedReceiptsCount} receipts matched
          </p>
        </div>
      </section>

      {/* Cashflow Timeline + Where Money Went */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Monthly Money Pulse
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compare inflows vs. spending pace across each statement month
                </p>
              </div>
              {metrics.spendingPacePct !== null && (
                <div className="text-right text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-400">
                    Latest Spend Pace:{' '}
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      metrics.spendingPacePct <= 85
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : metrics.spendingPacePct <= 100
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {metrics.spendingPacePct.toFixed(0)}% of avg inflow
                  </span>
                </div>
              )}
            </div>
            <CashflowChart
              buckets={metrics.monthlyBuckets}
              currency={cur}
              avgMonthlyInflow={metrics.avgMonthlyInflow}
              privacyBlurred={privacyBlurred}
            />
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Where Your Money Went
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tap any category to filter the ledger
              </p>
            </div>

            {metrics.categoryBreakdown.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No debit transactions categorized yet.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {metrics.categoryBreakdown.slice(0, 7).map((item) => (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() =>
                      onSelectCategory(item.category as TransactionCategory)
                    }
                    className="group flex flex-col gap-1.5 rounded-xl p-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate font-medium text-slate-800 group-hover:text-blue-700 dark:text-slate-200 dark:group-hover:text-blue-400">
                        {item.category}
                      </span>
                      <span
                        className={`shrink-0 font-mono tabular-nums text-slate-700 dark:text-slate-300 ${blur}`}
                      >
                        {formatCurrency(item.total, cur)}{' '}
                        <span className="text-slate-400 dark:text-slate-500">
                          ({item.sharePct.toFixed(1)}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-slate-900 transition-all group-hover:bg-blue-700 dark:bg-blue-500 dark:group-hover:bg-blue-400"
                        style={{
                          width: `${Math.min(100, Math.max(2, item.sharePct))}%`,
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Recipient & Person Breakdown ("How Much Did I Send Someone?") */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <UserCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recipient & Payee Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Search any person, Zelle/Venmo recipient, or merchant to see exactly how much you sent them
              </p>
            </div>
          </div>

          <div className="relative w-full lg:w-[360px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={recipientQuery}
              onChange={(e) => setRecipientQuery(e.target.value)}
              placeholder="Search who you sent money to (e.g. Sarah, Grace)..."
              aria-label="Search recipient or merchant total sent"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-9 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {recipientQuery && (
              <button
                type="button"
                onClick={() => setRecipientQuery('')}
                aria-label="Clear recipient search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {!recipientQuery.trim() ? (
          <div className="mt-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Top People & Payees Sent ({periodTag}) — tap any name to inspect exact totals
            </p>
            {metrics.topRecipients.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No outgoing payments recorded for this period.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {metrics.topRecipients.slice(0, 8).map((item) => (
                  <button
                    key={item.merchant}
                    type="button"
                    onClick={() => setRecipientQuery(item.merchant)}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-blue-700 dark:hover:bg-blue-950/30"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.merchant}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {item.count}x
                      </span>
                    </div>
                    <p
                      className={`font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                    >
                      {formatCurrency(item.total, cur)}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {item.isTransfer ? 'Transfer / Person' : item.category} · Last {item.lastDate}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : recipientSummary.matchingTransactions.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No transactions or email receipts matched &ldquo;{recipientSummary.query}&rdquo; in {periodTag}.
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            {/* Instant Total Sent Summary Row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Total Sent to &ldquo;{recipientSummary.query}&rdquo;
                </span>
                <p
                  className={`mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                >
                  {formatCurrency(recipientSummary.totalSent, cur)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Across {recipientSummary.sentCount} payment
                  {recipientSummary.sentCount === 1 ? '' : 's'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Received Back / Refunds
                </span>
                <p
                  className={`mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums ${blur}`}
                >
                  +{formatCurrency(recipientSummary.totalReceived, cur)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {recipientSummary.receivedCount} credit
                  {recipientSummary.receivedCount === 1 ? '' : 's'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Average Per Payment
                </span>
                <p
                  className={`mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                >
                  {formatCurrency(recipientSummary.averageSent, cur)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {recipientSummary.firstDate} → {recipientSummary.lastDate}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  By Year
                </span>
                <div className="mt-1.5 flex flex-col gap-1 font-mono text-xs tabular-nums">
                  {recipientSummary.byYear.map((yr) => (
                    <div
                      key={yr.year}
                      className="flex items-center justify-between text-slate-800 dark:text-slate-200"
                    >
                      <span>{yr.year}</span>
                      <span className={`font-semibold ${blur}`}>
                        {formatCurrency(yr.sent, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Matching Transactions Preview + Open in Activity */}
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {recipientSummary.matchingTransactions.slice(0, 6).map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {tx.date}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tx.merchant}
                      </span>
                      <span className="uppercase text-[10px] text-slate-400 dark:text-slate-500">
                        {tx.source}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {tx.matchedReceipt ? tx.matchedReceipt.subject : tx.description}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${blur} ${
                      tx.type === 'credit'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tx.type === 'credit' ? '+' : '-'}
                    {formatCurrency(tx.amount, tx.currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Showing {Math.min(6, recipientSummary.matchingTransactions.length)} of{' '}
                {recipientSummary.matchingTransactions.length} matching entries
              </span>
              <button
                type="button"
                onClick={() => onSearchRecipientInLedger(recipientSummary.query)}
                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
              >
                Open all in Activity Ledger
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Subscription & Price-Hike Radar + Priority Money Leaks */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Bills & Subscription Radar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Recurring charges & price increases detected automatically
              </p>
            </div>
            <Repeat className="h-4 w-4 shrink-0 text-slate-400" />
          </div>

          {metrics.subscriptions.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No recurring subscriptions detected yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
              {metrics.subscriptions.slice(0, 6).map((sub) => (
                <div
                  key={sub.merchant}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {sub.merchant}
                      </span>
                      {sub.hasReceipt && (
                        <MailCheck
                          className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                          aria-label="Gmail receipt linked"
                        />
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className={blur}>
                        ~{formatCurrency(sub.annualizedCost, cur)}/yr
                      </span>
                      {sub.deltaAmount !== null && sub.deltaAmount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-sans font-medium text-amber-700 dark:text-amber-400">
                            <TrendingUp className="h-3 w-3" />
                            Up +{formatCurrency(sub.deltaAmount, cur)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                  >
                    {formatCurrency(sub.latestAmount, cur)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Money Leaks & Review Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Actionable duplicates, avoidable fees, and price hikes
              </p>
            </div>
            {findings.length > 0 && (
              <button
                type="button"
                onClick={onOpenFindingsTab}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
              >
                Open Review Queue ({findings.length})
              </button>
            )}
          </div>

          {topFindings.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No anomalies or warnings flagged for {periodTag}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
              {topFindings.map((finding) => {
                const stickerKind =
                  finding.kind === 'duplicate'
                    ? 'duplicate'
                    : finding.kind === 'fee'
                    ? 'fee'
                    : finding.kind === 'subscription'
                    ? 'subscription'
                    : finding.severity === 'nominal'
                    ? 'savings'
                    : 'receipt';
                return (
                  <div key={finding.id} className="flex items-start gap-3 py-3.5">
                    <div className="mt-0.5">
                      <BitmojiSticker kind={stickerKind} size={30} />
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-medium">
                          {finding.severity === 'critical' ? (
                            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Action Needed
                            </span>
                          ) : finding.severity === 'warning' ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Worth Checking
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Healthy Signal
                            </span>
                          )}
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="capitalize text-slate-500 dark:text-slate-400">
                            {finding.kind}
                          </span>
                        </div>
                        {finding.impactAmount != null && (
                          <span
                            className={`font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                          >
                            {formatCurrency(finding.impactAmount, finding.currency || cur)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {finding.title}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {finding.detail}
                      </p>
                      {finding.relatedTransactionIds.length > 0 && (
                        <div className="mt-0.5">
                          <button
                            type="button"
                            onClick={() => onInspectFinding(finding)}
                            className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            Inspect {finding.relatedTransactionIds.length} charge
                            {finding.relatedTransactionIds.length === 1 ? '' : 's'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Connected Statements & Feeds */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Connected Statements & Mail Feeds
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified account balances and source summaries
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {documents.length} source{documents.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Account / Feed</th>
                <th className="py-2.5 px-3 font-medium">Period</th>
                <th className="py-2.5 px-3 text-right font-medium">Opening</th>
                <th className="py-2.5 px-3 text-right font-medium">Closing</th>
                <th className="py-2.5 px-3 text-right font-medium">Net Change</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 pl-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {documents.map((doc) => {
                const net = doc.computedInflows - doc.computedOutflows;
                return (
                  <tr
                    key={doc.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>{doc.bankName}</span>
                        {doc.accountSuffix && (
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            •••• {doc.accountSuffix}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {doc.fileName} · {doc.transactionCount} transactions
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                      {doc.periodLabel}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 ${blur}`}
                    >
                      {doc.openingBalance != null
                        ? formatCurrency(doc.openingBalance, doc.currency)
                        : '—'}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 ${blur}`}
                    >
                      {doc.closingBalance != null
                        ? formatCurrency(doc.closingBalance, doc.currency)
                        : '—'}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${blur} ${
                        net >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {net >= 0 ? '+' : ''}
                      {formatCurrency(net, doc.currency)}
                    </td>
                    <td className="py-3 px-3">
                      {doc.openingBalance == null || doc.closingBalance == null ? (
                        <span className="text-slate-500 dark:text-slate-400">
                          Mail receipt feed
                        </span>
                      ) : doc.reconciled ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Balanced
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400 font-mono tabular-nums ${blur}`}
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Diff {formatCurrency(doc.reconciliationDelta ?? 0, doc.currency)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveDocument(doc.id)}
                        title="Remove source from workspace"
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
