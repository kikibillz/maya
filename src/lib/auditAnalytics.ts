import type { AuditFinding, AuditTransaction, StatementDocument } from '../types/audit';

export function formatCurrency(amount: number, currency = 'USD'): string {
  const safeCode = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${safeCode} ${amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

export function formatCompactCurrency(amount: number, currency = 'USD'): string {
  const safeCode = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      notation: Math.abs(amount) >= 100000 ? 'compact' : 'standard',
      maximumFractionDigits: Math.abs(amount) >= 100000 ? 1 : 0,
    }).format(amount);
  } catch {
    return `${safeCode} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

export interface MonthlyFlowBucket {
  monthKey: string;
  label: string;
  inflows: number;
  outflows: number;
  net: number;
  count: number;
}

export interface CategoryBreakdownItem {
  category: string;
  total: number;
  count: number;
  sharePct: number;
}

export interface MerchantSummaryItem {
  merchant: string;
  total: number;
  totalReceived: number;
  count: number;
  category: string;
  isRecurring: boolean;
  isTransfer: boolean;
  lastDate: string;
}

export interface SubscriptionRadarItem {
  merchant: string;
  category: string;
  latestAmount: number;
  previousAmount: number | null;
  deltaAmount: number | null;
  annualizedCost: number;
  occurrences: number;
  lastDate: string;
  hasReceipt: boolean;
}

export interface RecipientBreakdownSummary {
  query: string;
  totalSent: number;
  sentCount: number;
  totalReceived: number;
  receivedCount: number;
  netSent: number;
  averageSent: number;
  firstDate: string | null;
  lastDate: string | null;
  byYear: Array<{
    year: string;
    sent: number;
    received: number;
    count: number;
  }>;
  matchingTransactions: AuditTransaction[];
}

export interface AuditMetricsSummary {
  primaryCurrency: string;
  totalInflows: number;
  totalOutflows: number;
  netCashflow: number;
  savingsRatePct: number | null;
  totalFees: number;
  recurringTotal: number;
  recoverableSavings: number;
  matchedReceiptsCount: number;
  avgMonthlyInflow: number;
  avgMonthlyOutflow: number;
  spendingPacePct: number | null;
  flaggedCount: number;
  criticalFindingsCount: number;
  warningFindingsCount: number;
  pendingReviewCount: number;
  monthlyBuckets: MonthlyFlowBucket[];
  categoryBreakdown: CategoryBreakdownItem[];
  topMerchants: MerchantSummaryItem[];
  topRecipients: MerchantSummaryItem[];
  subscriptions: SubscriptionRadarItem[];
}

export function extractAvailableYears(transactions: AuditTransaction[]): string[] {
  const years = new Set<string>();
  for (const tx of transactions) {
    if (/^\d{4}/.test(tx.date)) {
      years.add(tx.date.slice(0, 4));
    }
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function filterTransactionsByYear(
  transactions: AuditTransaction[],
  selectedYear: string
): AuditTransaction[] {
  if (!selectedYear || selectedYear === 'all') return transactions;
  return transactions.filter((tx) => tx.date.startsWith(`${selectedYear}-`));
}

export function filterFindingsByYear(
  findings: AuditFinding[],
  allTransactions: AuditTransaction[],
  selectedYear: string
): AuditFinding[] {
  if (!selectedYear || selectedYear === 'all') return findings;
  const yearTxIds = new Set(
    allTransactions
      .filter((tx) => tx.date.startsWith(`${selectedYear}-`))
      .map((tx) => tx.id)
  );
  return findings.filter((f) => {
    if (f.relatedTransactionIds.length === 0) return true;
    return f.relatedTransactionIds.some((id) => yearTxIds.has(id));
  });
}

export function computeRecipientBreakdown(
  transactions: AuditTransaction[],
  query: string
): RecipientBreakdownSummary {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return {
      query: '',
      totalSent: 0,
      sentCount: 0,
      totalReceived: 0,
      receivedCount: 0,
      netSent: 0,
      averageSent: 0,
      firstDate: null,
      lastDate: null,
      byYear: [],
      matchingTransactions: [],
    };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const matching = transactions
    .filter((tx) => {
      const hay = `${tx.merchant} ${tx.description} ${tx.category} ${
        tx.matchedReceipt?.subject ?? ''
      } ${tx.matchedReceipt?.from ?? ''} ${
        tx.matchedReceipt?.summary ?? ''
      }`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  let totalSent = 0;
  let sentCount = 0;
  let totalReceived = 0;
  let receivedCount = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  const yearMap = new Map<
    string,
    { sent: number; received: number; count: number }
  >();

  for (const tx of matching) {
    if (tx.type === 'debit') {
      totalSent += tx.amount;
      sentCount += 1;
    } else {
      totalReceived += tx.amount;
      receivedCount += 1;
    }

    if (!firstDate || tx.date < firstDate) firstDate = tx.date;
    if (!lastDate || tx.date > lastDate) lastDate = tx.date;

    const year = /^\d{4}/.test(tx.date) ? tx.date.slice(0, 4) : 'Unknown';
    const prev = yearMap.get(year) ?? { sent: 0, received: 0, count: 0 };
    if (tx.type === 'debit') prev.sent += tx.amount;
    else prev.received += tx.amount;
    prev.count += 1;
    yearMap.set(year, prev);
  }

  const byYear = Array.from(yearMap.entries())
    .map(([year, stats]) => ({ year, ...stats }))
    .sort((a, b) => b.year.localeCompare(a.year));

  return {
    query: query.trim(),
    totalSent,
    sentCount,
    totalReceived,
    receivedCount,
    netSent: totalSent - totalReceived,
    averageSent: sentCount > 0 ? totalSent / sentCount : 0,
    firstDate,
    lastDate,
    byYear,
    matchingTransactions: matching,
  };
}

/**
 * Links Gmail receipt metadata onto matching PDF statement debits
 * by matching amount (<= 0.05 difference) and date (+/- 3 days).
 */
export function linkGmailReceiptsToStatements(
  transactions: AuditTransaction[]
): AuditTransaction[] {
  const gmailReceipts = transactions.filter(
    (tx) => tx.source === 'gmail' && tx.type === 'debit' && tx.matchedReceipt
  );
  if (gmailReceipts.length === 0) return transactions;

  const toDayNumber = (iso: string): number | null => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? Math.floor(t / 86_400_000) : null;
  };

  return transactions.map((tx) => {
    if (tx.source !== 'pdf' || tx.type !== 'debit' || tx.matchedReceipt) {
      return tx;
    }
    const txDay = toDayNumber(tx.date);
    const match = gmailReceipts.find((g) => {
      if (Math.abs(g.amount - tx.amount) > 0.05) return false;
      if (g.currency !== tx.currency) return false;
      const gDay = toDayNumber(g.date);
      if (txDay !== null && gDay !== null && Math.abs(txDay - gDay) > 3) {
        return false;
      }
      return true;
    });
    if (!match || !match.matchedReceipt) return tx;
    return {
      ...tx,
      matchedReceipt: match.matchedReceipt,
    };
  });
}

export function computeAuditMetrics(
  transactions: AuditTransaction[],
  findings: AuditFinding[],
  documents: StatementDocument[]
): AuditMetricsSummary {
  const primaryCurrency =
    transactions[0]?.currency || documents[0]?.currency || 'USD';

  let totalInflows = 0;
  let totalOutflows = 0;
  let totalFees = 0;
  let recurringTotal = 0;
  let flaggedCount = 0;
  let matchedReceiptsCount = 0;

  const monthMap = new Map<string, MonthlyFlowBucket>();
  const categoryMap = new Map<string, { total: number; count: number }>();
  const merchantMap = new Map<
    string,
    {
      total: number;
      totalReceived: number;
      count: number;
      category: string;
      isRecurring: boolean;
      isTransfer: boolean;
      lastDate: string;
    }
  >();
  const recurringSeriesMap = new Map<
    string,
    Array<{ date: string; amount: number; category: string; hasReceipt: boolean }>
  >();

  for (const tx of transactions) {
    if (tx.matchedReceipt) {
      matchedReceiptsCount += 1;
    }

    const merchantKey = tx.merchant || tx.description;
    const isTransfer =
      tx.category === 'Transfers & Remittance' ||
      /\b(zelle|venmo|cash app|paypal|transfer|wire|remit|sent to)\b/i.test(
        `${tx.merchant} ${tx.description}`
      );

    if (tx.type === 'credit') {
      totalInflows += tx.amount;
      const existing = merchantMap.get(merchantKey);
      if (existing) {
        existing.totalReceived += tx.amount;
        existing.count += 1;
        if (tx.date > existing.lastDate) existing.lastDate = tx.date;
      }
    } else {
      totalOutflows += tx.amount;
      if (tx.category === 'Bank Fees & Interest') {
        totalFees += tx.amount;
      }
      if (tx.isRecurring) {
        recurringTotal += tx.amount;
        const list = recurringSeriesMap.get(merchantKey) ?? [];
        list.push({
          date: tx.date,
          amount: tx.amount,
          category: tx.category,
          hasReceipt: Boolean(tx.matchedReceipt),
        });
        recurringSeriesMap.set(merchantKey, list);
      }

      const prevCat = categoryMap.get(tx.category) ?? { total: 0, count: 0 };
      categoryMap.set(tx.category, {
        total: prevCat.total + tx.amount,
        count: prevCat.count + 1,
      });

      const prevMerch = merchantMap.get(merchantKey) ?? {
        total: 0,
        totalReceived: 0,
        count: 0,
        category: tx.category,
        isRecurring: false,
        isTransfer,
        lastDate: tx.date,
      };
      merchantMap.set(merchantKey, {
        total: prevMerch.total + tx.amount,
        totalReceived: prevMerch.totalReceived,
        count: prevMerch.count + 1,
        category: prevMerch.category,
        isRecurring: prevMerch.isRecurring || Boolean(tx.isRecurring),
        isTransfer: prevMerch.isTransfer || isTransfer,
        lastDate: tx.date > prevMerch.lastDate ? tx.date : prevMerch.lastDate,
      });
    }

    if (tx.flagReason) {
      flaggedCount += 1;
    }

    const monthKey = /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : 'Unknown';
    const existingMonth = monthMap.get(monthKey) ?? {
      monthKey,
      label: formatMonthLabel(monthKey),
      inflows: 0,
      outflows: 0,
      net: 0,
      count: 0,
    };
    if (tx.type === 'credit') {
      existingMonth.inflows += tx.amount;
    } else {
      existingMonth.outflows += tx.amount;
    }
    existingMonth.net = existingMonth.inflows - existingMonth.outflows;
    existingMonth.count += 1;
    monthMap.set(monthKey, existingMonth);
  }

  const netCashflow = totalInflows - totalOutflows;
  const savingsRatePct =
    totalInflows > 0 ? ((totalInflows - totalOutflows) / totalInflows) * 100 : null;

  const monthlyBuckets = Array.from(monthMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  const activeMonths = Math.max(1, monthlyBuckets.length);
  const avgMonthlyInflow = totalInflows / activeMonths;
  const avgMonthlyOutflow = totalOutflows / activeMonths;
  const latestMonth = monthlyBuckets[monthlyBuckets.length - 1];
  const spendingPacePct =
    latestMonth && avgMonthlyInflow > 0
      ? (latestMonth.outflows / avgMonthlyInflow) * 100
      : null;

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(
    categoryMap.entries()
  )
    .map(([category, stats]) => ({
      category,
      total: stats.total,
      count: stats.count,
      sharePct: totalOutflows > 0 ? (stats.total / totalOutflows) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const allRecipients: MerchantSummaryItem[] = Array.from(merchantMap.entries())
    .map(([merchant, stats]) => ({
      merchant,
      total: stats.total,
      totalReceived: stats.totalReceived,
      count: stats.count,
      category: stats.category,
      isRecurring: stats.isRecurring,
      isTransfer: stats.isTransfer,
      lastDate: stats.lastDate,
    }))
    .sort((a, b) => b.total - a.total);

  const topMerchants = allRecipients.slice(0, 8);
  const topRecipients = allRecipients
    .filter((r) => r.isTransfer)
    .concat(allRecipients.filter((r) => !r.isTransfer))
    .slice(0, 8);

  const subscriptions: SubscriptionRadarItem[] = Array.from(
    recurringSeriesMap.entries()
  )
    .map(([merchant, entries]) => {
      const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
      const latest = sorted[sorted.length - 1];
      const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
      const deltaAmount =
        prev && Math.abs(latest.amount - prev.amount) >= 0.01
          ? Number((latest.amount - prev.amount).toFixed(2))
          : null;
      return {
        merchant,
        category: latest.category,
        latestAmount: latest.amount,
        previousAmount: prev ? prev.amount : null,
        deltaAmount,
        annualizedCost: Number((latest.amount * 12).toFixed(2)),
        occurrences: sorted.length,
        lastDate: latest.date,
        hasReceipt: sorted.some((e) => e.hasReceipt),
      };
    })
    .sort((a, b) => {
      const aHike = a.deltaAmount && a.deltaAmount > 0 ? 1 : 0;
      const bHike = b.deltaAmount && b.deltaAmount > 0 ? 1 : 0;
      if (aHike !== bHike) return bHike - aHike;
      return b.latestAmount - a.latestAmount;
    });

  const criticalFindingsCount = findings.filter(
    (f) => f.severity === 'critical'
  ).length;
  const warningFindingsCount = findings.filter(
    (f) => f.severity === 'warning'
  ).length;
  const pendingReviewCount = findings.filter(
    (f) => (f.reviewStatus ?? 'pending') === 'pending' && f.severity !== 'nominal'
  ).length;

  const recoverableSavings = findings
    .filter(
      (f) =>
        (f.severity === 'critical' || f.severity === 'warning') &&
        f.reviewStatus !== 'legit'
    )
    .reduce((sum, f) => sum + (f.impactAmount ?? 0), 0);

  return {
    primaryCurrency,
    totalInflows,
    totalOutflows,
    netCashflow,
    savingsRatePct,
    totalFees,
    recurringTotal,
    recoverableSavings,
    matchedReceiptsCount,
    avgMonthlyInflow,
    avgMonthlyOutflow,
    spendingPacePct,
    flaggedCount,
    criticalFindingsCount,
    warningFindingsCount,
    pendingReviewCount,
    monthlyBuckets,
    categoryBreakdown,
    topMerchants,
    topRecipients,
    subscriptions,
  };
}

function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

export function exportTransactionsToCsv(transactions: AuditTransaction[]): void {
  const headers = [
    'Date',
    'Merchant',
    'Description',
    'Category',
    'Type',
    'Amount',
    'Currency',
    'Balance After',
    'Source',
    'Source Reference',
    'Matched Email Receipt',
    'Audit Flag',
  ];

  const escapeCell = (value: string | number | null | undefined) => {
    const str = value == null ? '' : String(value);
    const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const rows = transactions.map((tx) =>
    [
      tx.date,
      tx.merchant,
      tx.description,
      tx.category,
      tx.type,
      tx.amount.toFixed(2),
      tx.currency,
      tx.balanceAfter != null ? tx.balanceAfter.toFixed(2) : '',
      tx.source,
      tx.sourceRef,
      tx.matchedReceipt ? `${tx.matchedReceipt.subject} (${tx.matchedReceipt.from})` : '',
      tx.flagReason ?? '',
    ]
      .map(escapeCell)
      .join(',')
  );

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `meridian-audit-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
