import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  AlertTriangle,
  ArrowUpDown,
  Repeat,
  X,
  MailCheck,
  Calendar,
  Briefcase,
  Check,
} from 'lucide-react';
import type {
  AuditTransaction,
  PersonProfile,
  TaxTag,
  TransactionCategory,
} from '../types/audit';
import {
  computeRecipientBreakdown,
  computeTaxSummary,
  exportTransactionsToCsv,
  formatCurrency,
  matchesNameQuery,
} from '../lib/auditAnalytics';
import { BitmojiSticker } from './BitmojiCoach';

const CATEGORIES: TransactionCategory[] = [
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
];

const CATEGORY_MONAGRAM_TONES: Record<TransactionCategory, string> = {
  'Income & Payroll':
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  'Housing & Utilities':
    'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  'Software & Subscriptions':
    'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300',
  'Dining & Groceries':
    'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  'Transfers & Remittance':
    'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  'Bank Fees & Interest':
    'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
  'Travel & Transport':
    'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  'Healthcare & Insurance':
    'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300',
  'Shopping & Retail':
    'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  Other: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

function getMerchantInitials(merchant: string): string {
  const words = merchant
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

interface LedgerViewProps {
  transactions: AuditTransaction[];
  peopleProfiles?: PersonProfile[];
  initialCategoryFilter: TransactionCategory | 'All';
  initialSearchQuery?: string;
  availableYears?: string[];
  selectedYear?: string;
  onSelectYear?: (year: string) => void;
  highlightedIds: string[] | null;
  privacyBlurred: boolean;
  onClearHighlightedIds: () => void;
  onUpdateCategory: (txId: string, category: TransactionCategory) => void;
  onUpdateTaxTag: (txId: string, taxTag: TaxTag) => void;
  onBulkUpdateTaxTag: (txIds: string[], taxTag: TaxTag) => void;
  onToggleSelfTransfer: (txId: string) => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  transactions,
  peopleProfiles,
  initialCategoryFilter,
  initialSearchQuery = '',
  availableYears = [],
  selectedYear = 'all',
  onSelectYear,
  highlightedIds,
  privacyBlurred,
  onClearHighlightedIds,
  onUpdateCategory,
  onUpdateTaxTag,
  onBulkUpdateTaxTag,
  onToggleSelfTransfer,
}) => {
  const [search, setSearch] = useState(initialSearchQuery);
  const [typeFilter, setTypeFilter] = useState<'all' | 'credit' | 'debit'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pdf' | 'gmail'>('all');
  const [taxFilter, setTaxFilter] = useState<'all' | TaxTag>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>(
    initialCategoryFilter
  );
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [receiptsOnly, setReceiptsOnly] = useState(false);
  const [selfTransferFilter, setSelfTransferFilter] = useState<
    'all' | 'exclude' | 'only'
  >('all');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [justExportedCsv, setJustExportedCsv] = useState(false);

  const blur = privacyBlurred ? 'privacy-blur' : '';

  React.useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  React.useEffect(() => {
    setSearch(initialSearchQuery);
  }, [initialSearchQuery]);

  React.useEffect(() => {
    if (selectedTxId && !transactions.some((t) => t.id === selectedTxId)) {
      setSelectedTxId(null);
    }
  }, [transactions, selectedTxId]);

  const filtered = useMemo(() => {
    const trimmed = search.trim();
    const list = transactions.filter((tx) => {
      if (highlightedIds && !highlightedIds.includes(tx.id)) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (sourceFilter !== 'all' && tx.source !== sourceFilter) return false;
      if (taxFilter !== 'all' && (tx.taxTag ?? 'personal') !== taxFilter) return false;
      if (categoryFilter !== 'All' && tx.category !== categoryFilter) return false;
      if (flaggedOnly && !tx.flagReason) return false;
      if (receiptsOnly && !tx.matchedReceipt) return false;
      if (selfTransferFilter === 'exclude' && tx.isSelfTransfer) return false;
      if (selfTransferFilter === 'only' && !tx.isSelfTransfer) return false;
      if (trimmed) {
        if (!matchesNameQuery(tx, trimmed, peopleProfiles)) {
          // Also allow direct date prefix matching like "2026-04"
          if (!tx.date.toLowerCase().includes(trimmed.toLowerCase())) {
            return false;
          }
        }
      }
      return true;
    });

    return list.sort((a, b) => {
      const mul = sortDir === 'desc' ? -1 : 1;
      if (sortBy === 'amount') {
        return (a.amount - b.amount) * mul;
      }
      return a.date.localeCompare(b.date) * mul;
    });
  }, [
    transactions,
    peopleProfiles,
    highlightedIds,
    search,
    typeFilter,
    sourceFilter,
    taxFilter,
    categoryFilter,
    flaggedOnly,
    receiptsOnly,
    selfTransferFilter,
    sortBy,
    sortDir,
  ]);

  const taxSummary = useMemo(() => computeTaxSummary(filtered), [filtered]);
  const primaryCurrency = filtered[0]?.currency || transactions[0]?.currency || 'NGN';

  const searchTotals = useMemo(() => {
    if (!search.trim()) return null;
    const summary = computeRecipientBreakdown(filtered, search, peopleProfiles);
    const currency = filtered[0]?.currency || transactions[0]?.currency || 'NGN';
    return { ...summary, currency };
  }, [filtered, search, transactions, peopleProfiles]);

  const selectedTx = useMemo(
    () => transactions.find((t) => t.id === selectedTxId) ?? null,
    [transactions, selectedTxId]
  );

  const toggleSort = (col: 'date' | 'amount') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const isFilteredView =
    filtered.length !== transactions.length ||
    Boolean(
      search.trim() ||
        typeFilter !== 'all' ||
        sourceFilter !== 'all' ||
        taxFilter !== 'all' ||
        categoryFilter !== 'All' ||
        flaggedOnly ||
        receiptsOnly ||
        selfTransferFilter !== 'all' ||
        highlightedIds
    );

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const suffixParts: string[] = [];
    if (selectedYear && selectedYear !== 'all') suffixParts.push(selectedYear);
    if (isFilteredView) suffixParts.push('filtered');
    exportTransactionsToCsv(filtered, {
      filenameSuffix: suffixParts.length > 0 ? suffixParts.join('-') : undefined,
    });
    setJustExportedCsv(true);
    window.setTimeout(() => setJustExportedCsv(false), 2000);
  };

  const handleResetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setSourceFilter('all');
    setTaxFilter('all');
    setCategoryFilter('All');
    setFlaggedOnly(false);
    setReceiptsOnly(false);
    setSelfTransferFilter('all');
    if (highlightedIds) onClearHighlightedIds();
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:min-w-[220px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search person, merchant, bank line, or receipt..."
              aria-label="Search transactions"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-8 pr-8 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSelectYear && (
              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                <select
                  value={selectedYear}
                  onChange={(e) => onSelectYear(e.target.value)}
                  aria-label="Filter by year"
                  className="h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-3 font-mono text-xs text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['all', 'credit', 'debit'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {t === 'all' ? 'All' : t === 'credit' ? 'Money In' : 'Money Out'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['all', 'pdf', 'gmail'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSourceFilter(s)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium uppercase transition-colors whitespace-nowrap shrink-0 ${
                    sourceFilter === s
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {s === 'all' ? 'All Sources' : s}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setReceiptsOnly((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                receiptsOnly
                  ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <MailCheck className="h-3.5 w-3.5" />
              Matched Receipts
            </button>

            <button
              type="button"
              onClick={() => setFlaggedOnly((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                flaggedOnly
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Flagged Only
            </button>

            <select
              aria-label="Filter self-transfers"
              value={selfTransferFilter}
              onChange={(e) =>
                setSelfTransferFilter(
                  e.target.value as 'all' | 'exclude' | 'only'
                )
              }
              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Include Self-Transfers</option>
              <option value="exclude">Hide Self-Transfers</option>
              <option value="only">Self-Transfers Only</option>
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              title={
                isFilteredView
                  ? `Download ${filtered.length} filtered transactions as CSV`
                  : `Download all ${filtered.length} transactions as CSV`
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {justExportedCsv ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>
                {justExportedCsv
                  ? `Exported ${filtered.length} CSV`
                  : isFilteredView
                  ? `Export Filtered CSV (${filtered.length})`
                  : `Export CSV (${filtered.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Tax & Business Scope Filter + Bulk Tagging Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Briefcase className="h-3.5 w-3.5" />
              Tax & Scope:
            </span>
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'All Scope' },
                  { id: 'personal', label: 'Personal' },
                  { id: 'business', label: 'Business' },
                  { id: 'tax_deductible', label: 'Tax Deductible' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTaxFilter(item.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    taxFilter === item.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {(taxSummary.businessCount > 0 || taxSummary.taxDeductibleCount > 0) && (
              <span className={`font-mono tabular-nums text-slate-600 dark:text-slate-300 ${blur}`}>
                Business & Deductible Spend:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatCurrency(
                    taxSummary.totalDeductibleAndBusinessOutflows,
                    primaryCurrency
                  )}
                </strong>
              </span>
            )}

            {filtered.length > 0 && (
              <select
                aria-label="Bulk tag visible transactions"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value as TaxTag | '';
                  if (!val) return;
                  onBulkUpdateTaxTag(
                    filtered.map((t) => t.id),
                    val
                  );
                  e.target.value = '';
                }}
                className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="">Bulk tag {filtered.length} visible...</option>
                <option value="personal">Mark visible as Personal</option>
                <option value="business">Mark visible as Business</option>
                <option value="tax_deductible">Mark visible as Tax Deductible</option>
              </select>
            )}
          </div>
        </div>

        {searchTotals && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            <span>
              Sent{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {searchTotals.sentCount} {searchTotals.sentCount === 1 ? 'time' : 'times'}
              </strong>{' '}
              to &ldquo;{searchTotals.matchedProfile?.displayName || searchTotals.query}&rdquo;
              {selectedYear !== 'all' ? ` in ${selectedYear}` : ''}
              {searchTotals.expandedAliases.length > 1 && (
                <span className="text-indigo-700 dark:text-indigo-400">
                  {' '}
                  · {searchTotals.expandedAliases.length} name variations merged
                </span>
              )}
              {searchTotals.selfTransfersExcludedCount > 0 && (
                <span className="text-slate-500 dark:text-slate-400">
                  {' '}
                  · {searchTotals.selfTransfersExcludedCount} self-transfer
                  {searchTotals.selfTransfersExcludedCount === 1 ? '' : 's'} excluded
                </span>
              )}
              {searchTotals.identicalTransferCount > 0 && (
                <span className="text-blue-700 dark:text-blue-400">
                  {' '}
                  (includes {searchTotals.identicalTransferCount} identical-amount transfer
                  {searchTotals.identicalTransferCount === 1 ? '' : 's'})
                </span>
              )}
              {searchTotals.receivedCount > 0 && (
                <span className="text-slate-500 dark:text-slate-400">
                  {' '}
                  · {searchTotals.receivedCount} credit
                  {searchTotals.receivedCount === 1 ? '' : 's'}
                </span>
              )}
            </span>
            <div className={`flex flex-wrap items-center gap-4 font-mono tabular-nums ${blur}`}>
              <span>
                Total Sent:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatCurrency(searchTotals.totalSent, searchTotals.currency)}
                </strong>
              </span>
              <span>
                Received:{' '}
                <strong className="text-emerald-700 dark:text-emerald-400">
                  +{formatCurrency(searchTotals.totalReceived, searchTotals.currency)}
                </strong>
              </span>
            </div>
          </div>
        )}

        {highlightedIds && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
            <span>
              Filtered to {highlightedIds.length} transaction
              {highlightedIds.length === 1 ? '' : 's'} linked to the selected finding.
            </span>
            <button
              type="button"
              onClick={onClearHighlightedIds}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-300 whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              Show All
            </button>
          </div>
        )}
      </div>

      {/* Main Grid + Side-by-Side Receipt Detail Pane */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
        <section
          className={`min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            selectedTx ? 'xl:col-span-8' : 'xl:col-span-12'
          }`}
        >
          {/* Mobile Touch Card View */}
          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {filtered.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No transactions match your current filters.
              </div>
            ) : (
              filtered.map((tx) => {
                const isSelected = tx.id === selectedTxId;
                const toneClass =
                  CATEGORY_MONAGRAM_TONES[tx.category] ??
                  CATEGORY_MONAGRAM_TONES.Other;
                return (
                  <div
                    key={`mob-${tx.id}`}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setSelectedTxId(isSelected ? null : tx.id)
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedTxId(isSelected ? null : tx.id);
                      }
                    }}
                    className={`flex flex-col gap-2 p-3.5 text-xs transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold tracking-tight ${toneClass}`}
                        >
                          {getMerchantInitials(tx.merchant)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                            <span className="truncate">{tx.merchant}</span>
                            {tx.isRecurring && (
                              <Repeat
                                className="h-3 w-3 shrink-0 text-slate-400"
                                aria-label="Recurring"
                              />
                            )}
                            {tx.matchedReceipt && (
                              <MailCheck
                                className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                                aria-label="Email receipt matched"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {tx.date} · {tx.category}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${blur} ${
                          tx.type === 'credit'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}
                        {formatCurrency(tx.amount, tx.currency)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pl-10">
                      <div className="min-w-0 flex-1">
                        {tx.isSelfTransfer ? (
                          <span className="font-medium text-blue-700 dark:text-blue-400">
                            Self-Transfer
                          </span>
                        ) : tx.flagReason ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span className="truncate">{tx.flagReason}</span>
                          </span>
                        ) : (
                          <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {tx.matchedReceipt ? tx.matchedReceipt.subject : tx.description}
                          </span>
                        )}
                      </div>

                      <div
                        className="shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          aria-label={`Tax scope for ${tx.merchant}`}
                          value={tx.taxTag ?? 'personal'}
                          onChange={(e) =>
                            onUpdateTaxTag(tx.id, e.target.value as TaxTag)
                          }
                          className={`h-7 rounded-lg border px-2 text-[11px] font-medium focus:border-blue-600 focus:outline-none ${
                            tx.taxTag === 'business'
                              ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                              : tx.taxTag === 'tax_deductible'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <option value="personal">Personal</option>
                          <option value="business">Business</option>
                          <option value="tax_deductible">Tax Deductible</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Tablet & Desktop Data Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('date')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      Date
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium">Merchant & Context</th>
                  <th className="py-2.5 px-3 font-medium">Category</th>
                  <th className="py-2.5 px-3 font-medium">Scope</th>
                  <th className="py-2.5 px-3 font-medium">Source</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      Amount
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No transactions match your current filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((tx) => {
                    const isSelected = tx.id === selectedTxId;
                    const toneClass =
                      CATEGORY_MONAGRAM_TONES[tx.category] ??
                      CATEGORY_MONAGRAM_TONES.Other;
                    return (
                      <tr
                        key={tx.id}
                        onClick={() =>
                          setSelectedTxId(isSelected ? null : tx.id)
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-3 font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="py-3 px-3 max-w-[300px]">
                          <div className="flex items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold tracking-tight ${toneClass}`}
                            >
                              {getMerchantInitials(tx.merchant)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                                <span className="truncate">{tx.merchant}</span>
                                {tx.isRecurring && (
                                  <Repeat
                                    className="h-3 w-3 shrink-0 text-slate-400"
                                    aria-label="Recurring"
                                  />
                                )}
                                {tx.matchedReceipt && (
                                  <MailCheck
                                    className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                                    aria-label="Email receipt matched"
                                  />
                                )}
                              </div>
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {tx.matchedReceipt
                                  ? tx.matchedReceipt.subject
                                  : tx.description}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {tx.category}
                        </td>
                        <td
                          className="py-3 px-3 whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            aria-label={`Tax scope for ${tx.merchant}`}
                            value={tx.taxTag ?? 'personal'}
                            onChange={(e) =>
                              onUpdateTaxTag(tx.id, e.target.value as TaxTag)
                            }
                            className={`h-7 rounded-lg border px-2 text-[11px] font-medium focus:border-blue-600 focus:outline-none ${
                              tx.taxTag === 'business'
                                ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                : tx.taxTag === 'tax_deductible'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <option value="personal">Personal</option>
                            <option value="business">Business</option>
                            <option value="tax_deductible">Tax Deductible</option>
                          </select>
                        </td>
                        <td className="py-3 px-3 text-slate-500 dark:text-slate-400 uppercase whitespace-nowrap">
                          {tx.source}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {tx.isSelfTransfer ? (
                            <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-400">
                              Self-Transfer
                            </span>
                          ) : tx.flagReason ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[150px]">
                                {tx.flagReason}
                              </span>
                            </span>
                          ) : tx.matchedReceipt ? (
                            <span className="text-blue-700 dark:text-blue-400">
                              Receipt matched
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-600">—</span>
                          )}
                        </td>
                        <td
                          className={`py-3 pl-3 pr-4 text-right font-mono font-medium tabular-nums whitespace-nowrap ${blur} ${
                            tx.type === 'credit'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {tx.type === 'credit' ? '+' : '-'}
                          {formatCurrency(tx.amount, tx.currency)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Showing {filtered.length} of {transactions.length} transactions
            </span>
            <div className="flex items-center gap-3">
              {isFilteredView && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap"
                >
                  Reset Filters
                </button>
              )}
              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {isFilteredView
                      ? `Download Filtered CSV (${filtered.length})`
                      : `Download CSV (${filtered.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>

        {selectedTx && (
          <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                    CATEGORY_MONAGRAM_TONES[selectedTx.category] ??
                    CATEGORY_MONAGRAM_TONES.Other
                  }`}
                >
                  {getMerchantInitials(selectedTx.merchant)}
                </span>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {selectedTx.date} · {selectedTx.source.toUpperCase()}
                  </p>
                  <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                    {selectedTx.merchant}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTxId(null)}
                aria-label="Close transaction details"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Amount</span>
                <span
                  className={`font-mono text-base font-semibold tabular-nums ${blur} ${
                    selectedTx.type === 'credit'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {selectedTx.type === 'credit' ? '+' : '-'}
                  {formatCurrency(selectedTx.amount, selectedTx.currency)}
                </span>
              </div>

              {selectedTx.balanceAfter != null && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    Running Balance
                  </span>
                  <span
                    className={`font-mono text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                  >
                    {formatCurrency(selectedTx.balanceAfter, selectedTx.currency)}
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  Bank Statement Line
                </span>
                <p className="rounded-xl bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
                  {selectedTx.description}
                </p>
              </div>

              {selectedTx.matchedReceipt && (
                <div className="flex flex-col gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/40">
                  <div className="flex items-center gap-2 font-medium text-blue-900 dark:text-blue-200">
                    <BitmojiSticker kind="receipt" size={24} />
                    <span>Matched Gmail Receipt</span>
                  </div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {selectedTx.matchedReceipt.subject}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    From: {selectedTx.matchedReceipt.from}
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                    {selectedTx.matchedReceipt.summary}
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="tx-category-select"
                  className="text-slate-500 dark:text-slate-400"
                >
                  Category
                </label>
                <select
                  id="tx-category-select"
                  value={selectedTx.category}
                  onChange={(e) =>
                    onUpdateCategory(
                      selectedTx.id,
                      e.target.value as TransactionCategory
                    )
                  }
                  className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="tx-tax-select"
                  className="text-slate-500 dark:text-slate-400"
                >
                  Tax / Business Scope
                </label>
                <select
                  id="tx-tax-select"
                  value={selectedTx.taxTag ?? 'personal'}
                  onChange={(e) =>
                    onUpdateTaxTag(selectedTx.id, e.target.value as TaxTag)
                  }
                  className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="personal">Personal</option>
                  <option value="business">Business</option>
                  <option value="tax_deductible">Tax Deductible</option>
                </select>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                <span className="text-slate-700 dark:text-slate-200">
                  Internal / Self-Transfer (exclude from totals)
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedTx.isSelfTransfer)}
                  onChange={() => onToggleSelfTransfer(selectedTx.id)}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <div className="flex flex-col gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Source File</span>
                <span className="truncate text-slate-800 dark:text-slate-200">
                  {selectedTx.sourceRef}
                </span>
              </div>

              {selectedTx.flagReason && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div>
                    <p className="font-medium">Audit Note</p>
                    <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                      {selectedTx.flagReason}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
