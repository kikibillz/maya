import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
  FileDown,
  Loader2,
  Briefcase,
  SlidersHorizontal,
  Clock,
  Activity,
  Target,
  TrendingDown,
  Bell,
  BellOff,
  Play,
  Users,
} from 'lucide-react';
import type {
  AuditFinding,
  AuditTransaction,
  BudgetPreferences,
  PersonProfile,
  StatementDocument,
  TransactionCategory,
} from '../types/audit';
import type {
  AuditMetricsSummary,
  ForecastScenario,
  WrappedGranularity,
} from '../lib/auditAnalytics';
import {
  computeCashflowForecast,
  computeFinancialHealthAndRunway,
  computeMonthlySpikeDigest,
  computePaydayAndBudgets,
  computeRecipientBreakdown,
  computeTaxSummary,
  computeWrappedSummary,
  extractAvailableMonths,
  formatCompactCurrency,
  formatCurrency,
} from '../lib/auditAnalytics';
import { CashflowChart } from './CashflowChart';
import { CashflowForecastWidget } from './CashflowForecastWidget';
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
  peopleProfiles?: PersonProfile[];
  availableYears: string[];
  selectedYear: string;
  onSelectYear: (year: string) => void;
  budgetPrefs: BudgetPreferences;
  onUpdateBudgetPrefs: (next: BudgetPreferences) => void;
  privacyBlurred: boolean;
  coachPersona?: BitmojiPersonaId;
  onSelectCategory: (category: TransactionCategory) => void;
  onSearchRecipientInLedger: (query: string) => void;
  onOpenPeopleDirectory?: (query?: string) => void;
  onInspectFinding: (finding: AuditFinding) => void;
  onOpenFindingsTab: () => void;
  onOpenLedgerTab: () => void;
  onOpenInquiryTab: () => void;
  onRemoveDocument: (docId: string) => void;
  onExportPdf: () => void;
  isExportingPdf?: boolean;
  onOpenWrapped?: (granularity: WrappedGranularity, periodKey?: string) => void;
}

const BUDGETABLE_CATEGORIES: TransactionCategory[] = [
  'Dining & Groceries',
  'Transfers & Remittance',
  'Travel & Transport',
  'Shopping & Retail',
  'Software & Subscriptions',
  'Housing & Utilities',
  'Healthcare & Insurance',
  'Bank Fees & Interest',
  'Other',
];

const THRESHOLD_OPTIONS = [70, 75, 80, 85, 90];

export const OverviewView: React.FC<OverviewViewProps> = ({
  metrics,
  documents,
  findings,
  transactions,
  peopleProfiles,
  availableYears,
  selectedYear,
  onSelectYear,
  budgetPrefs,
  onUpdateBudgetPrefs,
  privacyBlurred,
  coachPersona = 'maya',
  onSelectCategory,
  onSearchRecipientInLedger,
  onOpenPeopleDirectory,
  onInspectFinding,
  onOpenFindingsTab,
  onOpenLedgerTab,
  onOpenInquiryTab,
  onRemoveDocument,
  onExportPdf,
  isExportingPdf = false,
  onOpenWrapped,
}) => {
  const [recipientQuery, setRecipientQuery] = useState('');
  const [isEditingBudgets, setIsEditingBudgets] = useState(false);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [hoveredBurnSegment, setHoveredBurnSegment] = useState<
    'weekday' | 'weekend' | null
  >(null);
  const [forecastScenario, setForecastScenario] =
    useState<ForecastScenario>('baseline');
  const shouldReduceMotion = useReducedMotion();
  const cur = metrics.primaryCurrency;
  const topFindings = findings.slice(0, 4);
  const blur = privacyBlurred ? 'privacy-blur' : '';

  const personaMeta =
    BITMOJI_PERSONAS.find((p) => p.id === coachPersona) ?? BITMOJI_PERSONAS[0];

  const recipientSummary = useMemo(
    () =>
      computeRecipientBreakdown(transactions, recipientQuery, peopleProfiles),
    [transactions, recipientQuery, peopleProfiles]
  );

  const paydayBudgets = useMemo(
    () => computePaydayAndBudgets(transactions, budgetPrefs),
    [transactions, budgetPrefs]
  );

  const budgetStatusByCategory = useMemo(() => {
    const map = new Map<string, (typeof paydayBudgets.categoryProgress)[number]>();
    for (const item of paydayBudgets.categoryProgress) {
      map.set(item.category, item);
    }
    return map;
  }, [paydayBudgets]);

  const activeCapAlerts = useMemo(
    () => paydayBudgets.alerts.filter((a) => !a.isMuted),
    [paydayBudgets.alerts]
  );

  const mutedCapAlertsCount = paydayBudgets.alerts.length - activeCapAlerts.length;

  const toggleMuteCategoryAlert = (category: TransactionCategory) => {
    const current = new Set(budgetPrefs.mutedAlertCategories ?? []);
    if (current.has(category)) {
      current.delete(category);
    } else {
      current.add(category);
    }
    onUpdateBudgetPrefs({
      ...budgetPrefs,
      mutedAlertCategories: Array.from(current),
    });
  };

  const taxSummary = useMemo(
    () => computeTaxSummary(transactions),
    [transactions]
  );

  const healthSummary = useMemo(
    () =>
      computeFinancialHealthAndRunway(
        metrics,
        documents,
        paydayBudgets,
        budgetPrefs
      ),
    [metrics, documents, paydayBudgets, budgetPrefs]
  );

  const spikeDigest = useMemo(
    () => computeMonthlySpikeDigest(transactions),
    [transactions]
  );

  const cashflowForecast = useMemo(
    () =>
      computeCashflowForecast(
        transactions,
        metrics,
        healthSummary.estimatedCashBalance,
        forecastScenario
      ),
    [transactions, metrics, healthSummary.estimatedCashBalance, forecastScenario]
  );

  const availableWrappedMonths = useMemo(
    () => extractAvailableMonths(transactions),
    [transactions]
  );
  const [wrappedGranularity, setWrappedGranularity] =
    useState<WrappedGranularity>('monthly');
  const [wrappedMonthKey, setWrappedMonthKey] = useState<string>('');
  const [wrappedYearKey, setWrappedYearKey] = useState<string>('');

  const resolvedWrappedPeriodKey =
    wrappedGranularity === 'monthly'
      ? availableWrappedMonths.some((m) => m.key === wrappedMonthKey)
        ? wrappedMonthKey
        : availableWrappedMonths[0]?.key || 'all'
      : availableYears.includes(wrappedYearKey)
      ? wrappedYearKey
      : selectedYear !== 'all' && availableYears.includes(selectedYear)
      ? selectedYear
      : availableYears[0] || 'all';

  const wrappedPreview = useMemo(
    () =>
      computeWrappedSummary(
        transactions,
        findings,
        documents,
        wrappedGranularity,
        resolvedWrappedPeriodKey
      ),
    [
      transactions,
      findings,
      documents,
      wrappedGranularity,
      resolvedWrappedPeriodKey,
    ]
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

        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExportingPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>{isExportingPdf ? 'Generating PDF...' : 'Export PDF Report'}</span>
          </button>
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

      {/* Spotify-Wrapped-Style Monthly & Yearly Money Wrapped Launcher */}
      {onOpenWrapped && wrappedPreview && (
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-blue-950 p-5 text-white lg:flex-row lg:items-center">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="font-semibold uppercase tracking-wide">
                Money Wrapped · {wrappedPreview.periodLabel}
              </span>
            </div>
            <h2 className="text-base font-bold tracking-tight text-white">
              {wrappedPreview.persona.title}
            </h2>
            <p className={`text-xs text-slate-300 font-mono tabular-nums ${blur}`}>
              #1 Category: {wrappedPreview.topCategories[0]?.category ?? '—'} ·{' '}
              #1 Payee: {wrappedPreview.topPersonTransfer?.merchant ?? '—'} ·{' '}
              Net: {wrappedPreview.netSaved >= 0 ? '+' : ''}
              {formatCompactCurrency(wrappedPreview.netSaved, cur)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="Wrapped period mode"
              className="inline-flex rounded-xl bg-white/10 p-1 text-xs font-medium"
            >
              <button
                type="button"
                role="tab"
                aria-selected={wrappedGranularity === 'monthly'}
                onClick={() => setWrappedGranularity('monthly')}
                className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                  wrappedGranularity === 'monthly'
                    ? 'bg-white text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={wrappedGranularity === 'yearly'}
                onClick={() => setWrappedGranularity('yearly')}
                className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                  wrappedGranularity === 'yearly'
                    ? 'bg-white text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Yearly
              </button>
            </div>

            <select
              aria-label="Choose Money Wrapped period"
              value={resolvedWrappedPeriodKey}
              onChange={(e) => {
                if (wrappedGranularity === 'monthly') {
                  setWrappedMonthKey(e.target.value);
                } else {
                  setWrappedYearKey(e.target.value);
                }
              }}
              className="h-9 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-medium text-white focus:outline-none"
            >
              {wrappedGranularity === 'monthly'
                ? availableWrappedMonths.map((m) => (
                    <option key={m.key} value={m.key} className="text-slate-900">
                      {m.label}
                    </option>
                  ))
                : availableYears.map((y) => (
                    <option key={y} value={y} className="text-slate-900">
                      Year {y}
                    </option>
                  ))}
            </select>

            <button
              type="button"
              onClick={() =>
                onOpenWrapped(wrappedGranularity, resolvedWrappedPeriodKey)
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Play Wrapped</span>
            </button>
          </div>
        </section>
      )}

      {/* Consumer KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Money In</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p
            className={`mt-2 break-words font-mono text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
          >
            {formatCurrency(metrics.totalInflows, cur)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across {documents.length} connected source{documents.length === 1 ? '' : 's'}
            {metrics.selfTransfersCount > 0 && (
              <span className="ml-1 text-blue-700 dark:text-blue-400">
                · {metrics.selfTransfersCount} self-transfer
                {metrics.selfTransfersCount === 1 ? '' : 's'} excluded
              </span>
            )}
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Money Out</span>
            <ArrowUpRight className="h-4 w-4 text-slate-700 dark:text-slate-300" />
          </div>
          <p
            className={`mt-2 break-words font-mono text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
          >
            {formatCurrency(metrics.totalOutflows, cur)}
          </p>
          <p
            className={`mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums ${blur}`}
          >
            Fees: {formatCurrency(metrics.totalFees, cur)} · Bills: {formatCurrency(metrics.recurringTotal, cur)}
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Net Saved</span>
            <Scale className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <p
            className={`mt-2 break-words font-mono text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${blur} ${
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

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Potential Savings Found</span>
            <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p
            className={`mt-2 break-words font-mono text-xl sm:text-2xl font-semibold tracking-tight text-amber-700 dark:text-amber-400 tabular-nums ${blur}`}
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
        <motion.div
          key={`pulse-chart-${selectedYear}`}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Monthly Money Pulse
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hover or tap any month for inflows, outflows & trend details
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
        </motion.div>

        <motion.div
          key={`category-chart-${selectedYear}`}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Where Your Money Went
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hover for transaction breakdown or tap any category to filter
              </p>
            </div>

            {metrics.categoryBreakdown.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No debit transactions categorized yet.
              </p>
            ) : (
              <div
                className="flex flex-col gap-2"
                onMouseLeave={() => setHoveredCategory(null)}
              >
                {metrics.categoryBreakdown.slice(0, 7).map((item, idx) => {
                  const isHovered = hoveredCategory === item.category;
                  const avgPerTxn = item.count > 0 ? item.total / item.count : 0;
                  const capStatus = budgetStatusByCategory.get(item.category);
                  return (
                    <div key={item.category} className="relative">
                      <button
                        type="button"
                        onMouseEnter={() => setHoveredCategory(item.category)}
                        onFocus={() => setHoveredCategory(item.category)}
                        onBlur={() => setHoveredCategory(null)}
                        onClick={() =>
                          onSelectCategory(item.category as TransactionCategory)
                        }
                        className="group flex w-full flex-col gap-1.5 rounded-xl p-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-medium text-slate-800 group-hover:text-blue-700 dark:text-slate-200 dark:group-hover:text-blue-400">
                              {item.category}
                            </span>
                            {capStatus && capStatus.status === 'exceeded' && (
                              <span className="shrink-0 text-[10px] font-semibold text-red-600 dark:text-red-400">
                                · Over Cap
                              </span>
                            )}
                            {capStatus && capStatus.status === 'warning' && (
                              <span className="shrink-0 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                · ≥{paydayBudgets.warningThresholdPct}% Cap
                              </span>
                            )}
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
                          <motion.div
                            key={`${selectedYear}-${item.category}-${Math.round(item.total)}`}
                            initial={
                              shouldReduceMotion
                                ? false
                                : { scaleX: 0, opacity: 0.4 }
                            }
                            animate={{ scaleX: 1, opacity: 1 }}
                            transition={{
                              duration: 0.45,
                              delay: Math.min(idx * 0.045, 0.35),
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            style={{
                              transformOrigin: 'left center',
                              width: `${Math.min(100, Math.max(2, item.sharePct))}%`,
                            }}
                            className={`h-full rounded-full transition-colors ${
                              isHovered
                                ? 'bg-blue-700 dark:bg-blue-400'
                                : capStatus?.status === 'exceeded'
                                ? 'bg-red-600 dark:bg-red-500'
                                : capStatus?.status === 'warning'
                                ? 'bg-amber-500 dark:bg-amber-400'
                                : 'bg-slate-900 dark:bg-blue-500'
                            }`}
                          />
                        </div>
                      </button>

                      <AnimatePresence>
                        {isHovered && (
                          <motion.div
                            role="tooltip"
                            initial={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: 4, scale: 0.97 }
                            }
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={
                              shouldReduceMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: 2, scale: 0.97 }
                            }
                            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                            className={`pointer-events-none absolute right-2 z-20 w-56 max-w-[calc(100%-16px)] rounded-xl border border-slate-200 bg-white/95 p-2.5 text-[11px] shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 ${
                              idx >= 4 ? 'bottom-full mb-1.5' : 'top-full mt-1'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 dark:border-slate-800">
                              <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {item.category}
                              </span>
                              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                                {item.sharePct.toFixed(1)}%
                              </span>
                            </div>
                            <div className={`mt-1.5 flex flex-col gap-0.5 font-mono tabular-nums text-slate-600 dark:text-slate-300 ${blur}`}>
                              <div className="flex items-center justify-between">
                                <span className="font-sans text-slate-500 dark:text-slate-400">Total Spent</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {formatCurrency(item.total, cur)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-sans text-slate-500 dark:text-slate-400">Transactions</span>
                                <span>{item.count} {item.count === 1 ? 'charge' : 'charges'}</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-sans text-slate-500 dark:text-slate-400">Avg Charge</span>
                                <span>{formatCurrency(avgPerTxn, cur)}</span>
                              </div>
                              {capStatus && (
                                <div className="mt-0.5 flex items-center justify-between border-t border-slate-100 pt-1 dark:border-slate-800">
                                  <span className="font-sans text-slate-500 dark:text-slate-400">
                                    {paydayBudgets.activeMonthLabel} Cap
                                  </span>
                                  <span
                                    className={`font-semibold ${
                                      capStatus.status === 'exceeded'
                                        ? 'text-red-600 dark:text-red-400'
                                        : capStatus.status === 'warning'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {capStatus.pct.toFixed(0)}% of {formatCurrency(capStatus.cap, cur)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      </section>

      {/* Predictive 3-Month Cashflow Forecasting */}
      <CashflowForecastWidget
        historicalBuckets={metrics.monthlyBuckets}
        forecast={cashflowForecast}
        scenario={forecastScenario}
        onScenarioChange={setForecastScenario}
        currency={cur}
        privacyBlurred={privacyBlurred}
      />

      {/* Payday Countdown, Category Budgets & Business/Tax Snapshot */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Monthly Spending Caps & Threshold Alerts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tracking {paydayBudgets.activeMonthLabel} spending across each category · Alerting at{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {paydayBudgets.warningThresholdPct}%
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span>Payday:</span>
                <select
                  aria-label="Payday day of month"
                  value={budgetPrefs.paydayDay}
                  onChange={(e) =>
                    onUpdateBudgetPrefs({
                      ...budgetPrefs,
                      paydayDay: Number(e.target.value),
                    })
                  }
                  className="bg-transparent font-mono font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Bell className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                <span>Warn at:</span>
                <select
                  aria-label="Category cap warning threshold percentage"
                  value={paydayBudgets.warningThresholdPct}
                  onChange={(e) =>
                    onUpdateBudgetPrefs({
                      ...budgetPrefs,
                      warningThresholdPct: Number(e.target.value),
                    })
                  }
                  className="bg-transparent font-mono font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
                >
                  {THRESHOLD_OPTIONS.map((pct) => (
                    <option key={pct} value={pct}>
                      {pct}%
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setIsEditingBudgets((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {isEditingBudgets ? 'Done Editing' : 'Edit Caps'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Until Next Payday ({paydayBudgets.nextPaydayLabel})
              </span>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {paydayBudgets.daysUntilPayday}{' '}
                {paydayBudgets.daysUntilPayday === 1 ? 'day' : 'days'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Safe-to-Spend / Day
              </span>
              <p
                className={`mt-1 font-mono text-xl font-semibold tabular-nums ${blur} ${
                  paydayBudgets.remainingBudget >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatCurrency(paydayBudgets.safeToSpendPerDay, cur)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {paydayBudgets.activeMonthLabel} Cap Status
              </span>
              <p className={`mt-1 font-mono text-sm font-semibold tabular-nums ${blur} text-slate-900 dark:text-slate-100`}>
                {formatCurrency(paydayBudgets.activeMonthSpent, cur)} /{' '}
                {formatCurrency(paydayBudgets.totalBudgetCap, cur)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {paydayBudgets.exceededCount > 0 || paydayBudgets.warningCount > 0
                  ? `${paydayBudgets.exceededCount} over cap · ${paydayBudgets.warningCount} warning${
                      paydayBudgets.warningCount === 1 ? '' : 's'
                    }`
                  : 'All categories within limits'}
              </p>
            </div>
          </div>

          {/* Active Monthly Cap Alerts & Threshold Warnings Feed */}
          {activeCapAlerts.length > 0 ? (
            <div
              role="region"
              aria-label="Category spending cap alerts and threshold warnings"
              className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>
                    {activeCapAlerts.length} Cap Alert
                    {activeCapAlerts.length === 1 ? '' : 's'} for{' '}
                    {paydayBudgets.activeMonthLabel}
                  </span>
                </div>
                {mutedCapAlertsCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBudgetPrefs({
                        ...budgetPrefs,
                        mutedAlertCategories: [],
                      })
                    }
                    className="text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    Restore {mutedCapAlertsCount} muted
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {activeCapAlerts.map((alert) => {
                  const isExceeded = alert.severity === 'exceeded';
                  return (
                    <div
                      key={alert.category}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                        isExceeded
                          ? 'border-red-200 bg-white dark:border-red-900/50 dark:bg-slate-900'
                          : 'border-amber-200 bg-white dark:border-amber-900/40 dark:bg-slate-900'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              isExceeded
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            {isExceeded ? 'Cap Exceeded' : `Threshold ≥${paydayBudgets.warningThresholdPct}%`}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {alert.category}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            ({alert.pct.toFixed(0)}% used · {alert.txCount}{' '}
                            {alert.txCount === 1 ? 'txn' : 'txns'})
                          </span>
                        </div>
                        <p className={`mt-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 ${blur}`}>
                          {isExceeded
                            ? `${formatCurrency(alert.spent, cur)} spent against ${formatCurrency(alert.cap, cur)} cap (+${formatCurrency(alert.overageOrRemaining, cur)} over)`
                            : `${formatCurrency(alert.spent, cur)} of ${formatCurrency(alert.cap, cur)} cap used (${formatCurrency(alert.overageOrRemaining, cur)} remaining)`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectCategory(alert.category)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMuteCategoryAlert(alert.category)}
                          title="Mute alert for this category"
                          aria-label={`Mute cap alert for ${alert.category}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <BellOff className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-200">
              <span className="inline-flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                All monitored categories in {paydayBudgets.activeMonthLabel} are below your{' '}
                {paydayBudgets.warningThresholdPct}% alert threshold.
              </span>
              {mutedCapAlertsCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBudgetPrefs({
                      ...budgetPrefs,
                      mutedAlertCategories: [],
                    })
                  }
                  className="text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  Restore {mutedCapAlertsCount} muted
                </button>
              )}
            </div>
          )}

          {isEditingBudgets ? (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4 sm:grid-cols-2 dark:border-blue-900/50 dark:bg-blue-950/20">
              {BUDGETABLE_CATEGORIES.map((cat) => {
                const val = budgetPrefs.categoryCaps[cat] ?? 0;
                return (
                  <label
                    key={cat}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                      {cat}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={val}
                      onChange={(e) => {
                        const parsed = Math.max(0, Number(e.target.value) || 0);
                        onUpdateBudgetPrefs({
                          ...budgetPrefs,
                          categoryCaps: {
                            ...budgetPrefs.categoryCaps,
                            [cat]: parsed,
                          },
                        });
                      }}
                      className="h-8 w-32 rounded-lg border border-slate-200 bg-white px-2.5 text-right font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </label>
                );
              })}
              <p className="sm:col-span-2 text-[11px] text-slate-500 dark:text-slate-400">
                Tip: Set any category cap to 0 to disable alerts for that category.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {paydayBudgets.categoryProgress.map((item, idx) => {
                const barColor =
                  item.status === 'exceeded'
                    ? 'bg-red-600 dark:bg-red-500'
                    : item.status === 'warning'
                    ? 'bg-amber-500 dark:bg-amber-400'
                    : 'bg-emerald-600 dark:bg-emerald-500';
                const cardBorder =
                  item.status === 'exceeded' && !item.isMutedAlert
                    ? 'border-red-200 bg-red-50/40 dark:border-red-900/50 dark:bg-red-950/15'
                    : item.status === 'warning' && !item.isMutedAlert
                    ? 'border-amber-200 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/15'
                    : 'border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30';
                const badgeText =
                  item.status === 'exceeded'
                    ? 'Over Cap'
                    : item.status === 'warning'
                    ? `Warning ≥${paydayBudgets.warningThresholdPct}%`
                    : 'On Track';
                const badgeClass =
                  item.status === 'exceeded'
                    ? 'text-red-700 dark:text-red-400'
                    : item.status === 'warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';

                return (
                  <div
                    key={item.category}
                    className={`flex flex-col gap-1.5 rounded-xl border p-3 transition-colors ${cardBorder}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectCategory(item.category)}
                        className="truncate font-medium text-slate-800 hover:text-blue-700 dark:text-slate-200 dark:hover:text-blue-400 text-left"
                      >
                        {item.category}
                      </button>
                      <span className={`font-semibold whitespace-nowrap text-[11px] ${badgeClass}`}>
                        {badgeText} ({item.pct.toFixed(0)}%)
                      </span>
                    </div>

                    {/* Progress track with vertical warning threshold marker */}
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <motion.div
                        key={`cap-${selectedYear}-${item.category}-${Math.round(item.spent)}`}
                        initial={shouldReduceMotion ? false : { scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: 0.45,
                          delay: Math.min(idx * 0.035, 0.3),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`h-full rounded-full ${barColor}`}
                        style={{
                          transformOrigin: 'left center',
                          width: `${Math.min(100, Math.max(2, item.pct))}%`,
                        }}
                      />
                      <span
                        title={`${paydayBudgets.warningThresholdPct}% warning threshold`}
                        aria-hidden="true"
                        style={{ left: `${paydayBudgets.warningThresholdPct}%` }}
                        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-slate-500/70 dark:bg-slate-300/70"
                      />
                    </div>

                    <div className={`flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ${blur}`}>
                      <span>
                        {formatCurrency(item.spent, cur)} / {formatCurrency(item.cap, cur)}
                      </span>
                      <span
                        className={
                          item.remaining < 0
                            ? 'font-semibold text-red-600 dark:text-red-400'
                            : ''
                        }
                      >
                        {item.remaining >= 0
                          ? `${formatCurrency(item.remaining, cur)} left`
                          : `+${formatCurrency(Math.abs(item.remaining), cur)} over`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Business & Tax-Ready Snapshot */}
        <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Briefcase className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Business & Tax Tagging
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Separate business & deductible expenses for tax prep
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  Business & Deductible Spend
                </span>
                <span className={`font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}>
                  {formatCurrency(taxSummary.totalDeductibleAndBusinessOutflows, cur)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  Business Inflows
                </span>
                <span className={`font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums ${blur}`}>
                  {formatCurrency(taxSummary.businessInflows, cur)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  Personal Spending
                </span>
                <span className={`font-mono font-medium text-slate-700 dark:text-slate-300 tabular-nums ${blur}`}>
                  {formatCurrency(taxSummary.personalOutflows, cur)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Tagged Business / Tax Items
                </span>
                <span className="font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {taxSummary.businessCount + taxSummary.taxDeductibleCount} txns
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onOpenLedgerTab}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>Tag Transactions in Activity</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              disabled={isExportingPdf}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Export Tax & Audit PDF</span>
            </button>
          </div>
        </div>
      </section>

      {/* Financial Health Score, Cash Runway & Savings Goal Simulator + What Changed This Month */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-400">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Financial Health Score & Cash Runway
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Savings rate, emergency buffer, fee control & budget discipline
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800">
              <span className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {healthSummary.healthScore}
              </span>
              <span className="text-xs text-slate-400">/100</span>
              <span
                className={`ml-1 text-xs font-semibold ${
                  healthSummary.healthGrade === 'Strong'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : healthSummary.healthGrade === 'Steady'
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {healthSummary.healthGrade}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Emergency Cash Runway
              </span>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {healthSummary.runwayMonths !== null
                  ? `${healthSummary.runwayMonths.toFixed(1)} mos`
                  : '—'}
              </p>
              <p className={`mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ${blur}`}>
                Balance: {formatCurrency(healthSummary.estimatedCashBalance, cur)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Avg Monthly Burn
              </span>
              <p className={`mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}>
                {formatCurrency(healthSummary.monthlyBurnRate, cur)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Excludes self-transfers
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Score Breakdown
              </span>
              <p className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                Save {healthSummary.scoreBreakdown.savingsPts}/35 · Run {healthSummary.scoreBreakdown.runwayPts}/25
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Fees {healthSummary.scoreBreakdown.feeControlPts}/20 · Cap {healthSummary.scoreBreakdown.budgetPts}/20
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-3 text-xs text-slate-800 dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-slate-200">
            <span className="font-semibold">Next Best Move: </span>
            <span className={blur}>{healthSummary.topRecommendation}</span>
          </div>

          {/* Interactive Savings Goal Simulator */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/30">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <Target className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <span>Savings Goal Simulator</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <span>Target (₦):</span>
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    value={healthSummary.goalTarget}
                    onChange={(e) =>
                      onUpdateBudgetPrefs({
                        ...budgetPrefs,
                        savingsGoalTarget: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="h-8 w-28 rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <span>Months:</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={healthSummary.goalMonths}
                    onChange={(e) =>
                      onUpdateBudgetPrefs({
                        ...budgetPrefs,
                        savingsGoalMonths: Math.max(
                          1,
                          Math.min(120, Math.floor(Number(e.target.value) || 1))
                        ),
                      })
                    }
                    className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 text-right font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className={`text-slate-600 dark:text-slate-300 font-mono tabular-nums ${blur}`}>
                Need {formatCurrency(healthSummary.requiredMonthlySavings, cur)}/mo · Your avg:{' '}
                {formatCurrency(healthSummary.currentAvgMonthlySavings, cur)}/mo
              </span>
              <span
                className={`font-semibold ${
                  healthSummary.onTrackForGoal
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {healthSummary.onTrackForGoal
                  ? 'On track to hit goal'
                  : `Short by ${formatCurrency(healthSummary.monthlyGap, cur)}/mo`}
              </span>
            </div>

            {!healthSummary.onTrackForGoal && healthSummary.topTrimCategories.length > 0 && (
              <p className={`mt-2 text-[11px] text-slate-500 dark:text-slate-400 ${blur}`}>
                Biggest discretionary areas to trim:{' '}
                {healthSummary.topTrimCategories
                  .map((c) => `${c.category} (${formatCurrency(c.monthlyAvg, cur)}/mo)`)
                  .join(' · ')}
              </p>
            )}
          </div>
        </div>

        {/* What Changed This Month? Digest & Weekday vs. Weekend Split */}
        <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <TrendingDown className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  What Changed This Month?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {spikeDigest?.prevMonthLabel
                    ? `${spikeDigest.latestMonthLabel} vs ${spikeDigest.prevMonthLabel} spending shifts & habits`
                    : 'Spending shifts and weekday vs. weekend burn'}
                </p>
              </div>
            </div>

            {!spikeDigest ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Add outgoing transactions to see monthly shifts.
              </p>
            ) : (
              <div className="mt-4 flex flex-col gap-4">
                {spikeDigest.prevMonthLabel && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">
                        {spikeDigest.latestMonthLabel} Spend vs {spikeDigest.prevMonthLabel}
                      </span>
                      <p className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${blur} text-slate-900 dark:text-slate-100`}>
                        {formatCurrency(spikeDigest.latestOutflows, cur)}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${blur} ${
                        spikeDigest.momDeltaAmount <= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {spikeDigest.momDeltaAmount >= 0 ? '+' : ''}
                      {formatCurrency(spikeDigest.momDeltaAmount, cur)}
                      {spikeDigest.momDeltaPct !== null &&
                        ` (${spikeDigest.momDeltaPct >= 0 ? '+' : ''}${spikeDigest.momDeltaPct.toFixed(0)}%)`}
                    </span>
                  </div>
                )}

                {spikeDigest.topCategoryMovers.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Biggest Category Shifts ({spikeDigest.latestMonthLabel})
                    </p>
                    {spikeDigest.topCategoryMovers.map((m) => (
                      <div
                        key={m.category}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {m.category}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums whitespace-nowrap ${blur} ${
                            m.delta > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {m.delta >= 0 ? '+' : ''}
                          {formatCurrency(m.delta, cur)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className="relative rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  onMouseLeave={() => setHoveredBurnSegment(null)}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Weekday vs. Weekend Burn
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {spikeDigest.weekendSharePct.toFixed(0)}% on weekends
                    </span>
                  </div>
                  <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <motion.button
                      type="button"
                      aria-label={`Weekday spending ${formatCurrency(spikeDigest.weekdayOutflows, cur)}`}
                      onMouseEnter={() => setHoveredBurnSegment('weekday')}
                      onFocus={() => setHoveredBurnSegment('weekday')}
                      onBlur={() => setHoveredBurnSegment(null)}
                      initial={shouldReduceMotion ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                      style={{
                        transformOrigin: 'left center',
                        width: `${Math.max(4, 100 - spikeDigest.weekendSharePct)}%`,
                      }}
                      className={`h-full transition-opacity ${
                        hoveredBurnSegment === 'weekend' ? 'opacity-50' : 'opacity-100'
                      } bg-slate-800 dark:bg-blue-500 focus:outline-none`}
                    />
                    <motion.button
                      type="button"
                      aria-label={`Weekend spending ${formatCurrency(spikeDigest.weekendOutflows, cur)}`}
                      onMouseEnter={() => setHoveredBurnSegment('weekend')}
                      onFocus={() => setHoveredBurnSegment('weekend')}
                      onBlur={() => setHoveredBurnSegment(null)}
                      initial={shouldReduceMotion ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                      style={{
                        transformOrigin: 'left center',
                        width: `${Math.max(4, spikeDigest.weekendSharePct)}%`,
                      }}
                      className={`h-full transition-opacity ${
                        hoveredBurnSegment === 'weekday' ? 'opacity-50' : 'opacity-100'
                      } bg-amber-500 dark:bg-amber-400 focus:outline-none`}
                    />
                  </div>
                  <div className={`mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ${blur}`}>
                    <span>Mon–Fri: {formatCurrency(spikeDigest.weekdayOutflows, cur)}</span>
                    <span>Sat–Sun: {formatCurrency(spikeDigest.weekendOutflows, cur)}</span>
                  </div>

                  <AnimatePresence>
                    {hoveredBurnSegment && (
                      <motion.div
                        role="tooltip"
                        initial={
                          shouldReduceMotion
                            ? { opacity: 0 }
                            : { opacity: 0, y: 4, scale: 0.97 }
                        }
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={
                          shouldReduceMotion
                            ? { opacity: 0 }
                            : { opacity: 0, y: 2, scale: 0.97 }
                        }
                        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                        className={`pointer-events-none absolute bottom-full z-20 mb-2 w-56 max-w-[calc(100%-16px)] rounded-xl border border-slate-200 bg-white/95 p-2.5 text-[11px] shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 ${
                          hoveredBurnSegment === 'weekend' ? 'right-2' : 'left-2'
                        }`}
                      >
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1 dark:border-slate-800">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {hoveredBurnSegment === 'weekday'
                              ? 'Mon–Fri Weekday Spend'
                              : 'Sat–Sun Weekend Spend'}
                          </span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                            {hoveredBurnSegment === 'weekday'
                              ? `${(100 - spikeDigest.weekendSharePct).toFixed(1)}%`
                              : `${spikeDigest.weekendSharePct.toFixed(1)}%`}
                          </span>
                        </div>
                        <div className={`mt-1.5 flex flex-col gap-0.5 font-mono tabular-nums text-slate-600 dark:text-slate-300 ${blur}`}>
                          <div className="flex items-center justify-between">
                            <span className="font-sans text-slate-500 dark:text-slate-400">Total</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(
                                hoveredBurnSegment === 'weekday'
                                  ? spikeDigest.weekdayOutflows
                                  : spikeDigest.weekendOutflows,
                                cur
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="font-sans text-slate-500 dark:text-slate-400">Avg / Day Weight</span>
                            <span>
                              {formatCurrency(
                                hoveredBurnSegment === 'weekday'
                                  ? spikeDigest.weekdayOutflows / 5
                                  : spikeDigest.weekendOutflows / 2,
                                cur
                              )}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {spikeDigest.newMerchants.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      New Payees / Merchants in {spikeDigest.latestMonthLabel}
                    </p>
                    <div className={`flex flex-wrap gap-2 text-[11px] font-mono tabular-nums ${blur}`}>
                      {spikeDigest.newMerchants.map((nm) => (
                        <span
                          key={nm.merchant}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {nm.merchant}: {formatCurrency(nm.total, cur)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Recipient & Person Breakdown ("How Much Did I Send Someone?") */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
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
                Search any person, NIP/OPay transfer recipient, or merchant to see exactly how much you sent them
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            {onOpenPeopleDirectory && (
              <button
                type="button"
                onClick={() => onOpenPeopleDirectory(recipientQuery.trim() || undefined)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
              >
                <Users className="h-3.5 w-3.5" />
                Manage People &amp; Merge Names
              </button>
            )}
            <div className="relative w-full lg:w-[320px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={recipientQuery}
                onChange={(e) => setRecipientQuery(e.target.value)}
                placeholder="Search who you sent money to (e.g. Sarah, S. Adeyemi)..."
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
                      <span className="font-mono text-[11px] font-medium tabular-nums text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                        {item.sentCount} {item.sentCount === 1 ? 'time' : 'times'}
                      </span>
                    </div>
                    <p
                      className={`font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                    >
                      {formatCurrency(item.total, cur)}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {item.relationship
                        ? item.relationship.charAt(0).toUpperCase() +
                          item.relationship.slice(1)
                        : item.isTransfer
                        ? 'Transfer / Person'
                        : item.category}
                      {item.isMerged && item.aliasCount
                        ? ` · ${item.aliasCount} names`
                        : ''}{' '}
                      · Last {item.lastDate}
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
            {(recipientSummary.matchedProfile ||
              recipientSummary.expandedAliases.length > 1 ||
              recipientSummary.selfTransfersExcludedCount > 0) && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                {recipientSummary.matchedProfile && (
                  <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
                    Contact: {recipientSummary.matchedProfile.displayName} (
                    {recipientSummary.matchedProfile.relationship})
                  </span>
                )}
                {recipientSummary.expandedAliases.length > 1 && (
                  <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                    Combined {recipientSummary.expandedAliases.length} name variations
                  </span>
                )}
                {recipientSummary.selfTransfersExcludedCount > 0 && (
                  <span className="text-slate-500 dark:text-slate-400">
                    Excluded {recipientSummary.selfTransfersExcludedCount} self-transfer
                    {recipientSummary.selfTransfersExcludedCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            )}
            {/* Instant Total Sent & Frequency Summary Row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Times Sent to &ldquo;{recipientSummary.query}&rdquo;
                </span>
                <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {recipientSummary.sentCount}{' '}
                  {recipientSummary.sentCount === 1 ? 'time' : 'times'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {recipientSummary.identicalTransferCount > 0
                    ? `Includes ${recipientSummary.identicalTransferCount} identical-amount transfer${
                        recipientSummary.identicalTransferCount === 1 ? '' : 's'
                      }${
                        recipientSummary.sameDayIdenticalCount > 0
                          ? ` (${recipientSummary.sameDayIdenticalCount} same-day)`
                          : ''
                      }`
                    : recipientSummary.firstDate && recipientSummary.lastDate
                    ? `${recipientSummary.firstDate} → ${recipientSummary.lastDate}`
                    : 'All outgoing transfers counted'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Total Sent
                </span>
                <p
                  className={`mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                >
                  {formatCurrency(recipientSummary.totalSent, cur)}
                </p>
                <p className={`mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums ${blur}`}>
                  Avg {formatCurrency(recipientSummary.averageSent, cur)} per transfer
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
                  By Year (Times & Total)
                </span>
                <div className="mt-1.5 flex flex-col gap-1 font-mono text-xs tabular-nums">
                  {recipientSummary.byYear.map((yr) => (
                    <div
                      key={yr.year}
                      className="flex items-center justify-between gap-2 text-slate-800 dark:text-slate-200"
                    >
                      <span>
                        {yr.year}{' '}
                        <span className="text-slate-500 dark:text-slate-400">
                          ({yr.sentCount}x)
                        </span>
                      </span>
                      <span className={`font-semibold ${blur}`}>
                        {formatCurrency(yr.sent, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {recipientSummary.identicalGroups.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-2.5 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                <span className="font-medium">
                  Identical transfers included in your {recipientSummary.sentCount} sends:
                </span>
                <div className={`flex flex-wrap items-center gap-3 font-mono tabular-nums ${blur}`}>
                  {recipientSummary.identicalGroups.map((grp) => (
                    <span key={`${grp.currency}-${grp.amount}`}>
                      {grp.count}× {formatCurrency(grp.amount, grp.currency)} (
                      {formatCurrency(grp.total, grp.currency)})
                      {grp.sameDayCount > 0 ? ` · ${grp.sameDayCount} same-day` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Matching Transactions Preview + Open in Activity */}
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {recipientSummary.matchingTransactions.slice(0, 8).map((tx) => (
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
                Showing {Math.min(8, recipientSummary.matchingTransactions.length)} of{' '}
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
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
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

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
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
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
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

        <div className="w-full overflow-x-auto">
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
