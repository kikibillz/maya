import {
  computeFinancialHealthAndRunway,
  computeMonthlySpikeDigest,
  computePaydayAndBudgets,
  computeRecipientBreakdown,
  computeTaxSummary,
  formatCurrency,
  type AuditMetricsSummary,
} from './auditAnalytics';
import type {
  AuditFinding,
  AuditTransaction,
  BudgetPreferences,
  PersonProfile,
  StatementDocument,
} from '../types/audit';

export function answerAnalystQuestionLocally(params: {
  question: string;
  metrics: AuditMetricsSummary;
  documents: StatementDocument[];
  findings: AuditFinding[];
  transactions: AuditTransaction[];
  budgetPrefs: BudgetPreferences;
  peopleProfiles?: PersonProfile[];
}): string {
  const {
    question,
    metrics,
    documents,
    findings,
    transactions,
    budgetPrefs,
    peopleProfiles,
  } = params;
  const q = question.trim().toLowerCase();
  const cur = metrics.primaryCurrency;
  const fmt = (n: number) => formatCurrency(n, cur);

  if (transactions.length === 0) {
    return 'No transactions are loaded in this session yet. Upload a PDF/CSV bank statement, paste SMS/email alerts, or open the Sample Audit first.';
  }

  const budgetSummary = computePaydayAndBudgets(transactions, budgetPrefs);
  const taxSummary = computeTaxSummary(transactions);
  const health = computeFinancialHealthAndRunway(
    metrics,
    documents,
    budgetSummary,
    budgetPrefs
  );
  const spikes = computeMonthlySpikeDigest(transactions);

  // 1. Savings opportunities
  if (
    /\b(save|saving|savings|cut|reduce|recoverable|waste|leak)\b/.test(q)
  ) {
    const topCats = metrics.categoryBreakdown.slice(0, 3);
    const feeLine =
      metrics.totalFees > 0
        ? `• Bank fees & levies: ${fmt(metrics.totalFees)} (review SMS/maintenance & EMTL charges for waivers)`
        : '• Bank fees & levies: minimal fees detected';
    const subLine =
      metrics.subscriptions.length > 0
        ? `• Recurring subscriptions (${metrics.subscriptions.length}): ${fmt(
            metrics.recurringTotal
          )} total — check ${metrics.subscriptions
            .slice(0, 3)
            .map((s) => `${s.merchant} (${fmt(s.latestAmount)} latest, ${fmt(s.annualizedCost)}/yr)`)
            .join(', ')}`
        : '• No heavy recurring subscription drain detected';
    const critCount = findings.filter((f) => f.severity === 'critical').length;

    return [
      `Based on ${transactions.length} audited transactions, your estimated recoverable savings pool is ${fmt(
        metrics.recoverableSavings
      )}:`,
      feeLine,
      subLine,
      topCats.length > 0
        ? `• Top outflow categories to trim by 10–15%: ${topCats
            .map((c) => `${c.category} (${fmt(c.total)})`)
            .join(', ')}`
        : '',
      critCount > 0
        ? `• ${critCount} critical finding${
            critCount > 1 ? 's' : ''
          } (including possible duplicate debits) can be disputed directly in the Review Queue.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // 2. Financial health, cash runway & savings goal
  if (/\b(health|score|runway|goal|emergency|months|net|balance)\b/.test(q)) {
    const goalAmt = budgetPrefs.savingsGoalTarget ?? 0;
    const goalText =
      goalAmt > 0
        ? `Target savings goal: ${fmt(goalAmt)} over ${
            budgetPrefs.savingsGoalMonths ?? 6
          } months (recommended pace: ${fmt(health.requiredMonthlySavings)}/mo vs current net ${fmt(
            health.currentAvgMonthlySavings
          )}/mo).`
        : 'Set a target savings goal in Money Pulse to track your monthly gap.';
    return [
      `Financial Health Score: ${health.healthScore}/100 (${health.healthGrade})`,
      `• Inflows: ${fmt(metrics.totalInflows)} · Outflows: ${fmt(
        metrics.totalOutflows
      )} · Net Cashflow: ${fmt(metrics.netCashflow)} (${
        metrics.savingsRatePct !== null ? `${metrics.savingsRatePct.toFixed(1)}%` : 'N/A'
      } savings rate)`,
      `• Estimated Cash Runway: ${
        health.runwayMonths !== null
          ? `${health.runwayMonths.toFixed(1)} months`
          : 'Based on statement cashflow'
      } (avg monthly spend: ${fmt(health.monthlyBurnRate)})`,
      `• ${goalText}`,
    ].join('\n');
  }

  // 3. Tax & business / self-transfers
  if (/\b(tax|business|deductible|self|internal|transfer\s*exclude)\b/.test(q)) {
    return [
      `Tax & Business Ledger Summary:`,
      `• Tax-Deductible tagged: ${fmt(taxSummary.taxDeductibleExpenses)} (${taxSummary.taxDeductibleCount} txns)`,
      `• Business expenses tagged: ${fmt(taxSummary.businessExpenses)} (${taxSummary.businessCount} txns · inflows: ${fmt(taxSummary.businessInflows)})`,
      `• Combined Business + Deductible outflows: ${fmt(taxSummary.totalDeductibleAndBusinessOutflows)}`,
      `• Self / Internal Transfers excluded from spend & income: ${fmt(
        metrics.selfTransfersTotal
      )} across ${metrics.selfTransfersCount} transaction${
        metrics.selfTransfersCount === 1 ? '' : 's'
      }`,
    ].join('\n');
  }

  // 4. Monthly spike / subscriptions / fees / duplicates
  if (
    /\b(spike|change|month|increase|subscription|sub|recurring|fee|duplicate)\b/.test(
      q
    )
  ) {
    const spikeLine =
      spikes && spikes.prevMonthLabel
        ? `Month-over-month (${spikes.prevMonthLabel} → ${spikes.latestMonthLabel}): spending moved by ${
            spikes.momDeltaAmount >= 0 ? '+' : ''
          }${fmt(spikes.momDeltaAmount)}${
            spikes.momDeltaPct !== null
              ? ` (${spikes.momDeltaPct >= 0 ? '+' : ''}${spikes.momDeltaPct.toFixed(1)}%)`
              : ''
          }. ${
            spikes.topCategoryMovers.length > 0
              ? `Biggest movers: ${spikes.topCategoryMovers
                  .slice(0, 3)
                  .map(
                    (m) =>
                      `${m.category} (${m.delta >= 0 ? '+' : ''}${fmt(m.delta)})`
                  )
                  .join(', ')}.`
              : ''
          }`
        : 'Upload at least 2 months of statements for month-over-month spend change comparisons.';

    const subLines =
      metrics.subscriptions.length > 0
        ? `Recurring charges (${metrics.subscriptions.length}): ${metrics.subscriptions
            .slice(0, 5)
            .map(
              (s) =>
                `${s.merchant} (${fmt(s.latestAmount)}${
                  s.deltaAmount !== null && s.deltaAmount > 0 ? ' — increased!' : ''
                })`
            )
            .join(', ')}`
        : 'No recurring subscriptions flagged yet.';

    return [
      spikeLine,
      subLines,
      `Total bank fees & levies detected: ${fmt(metrics.totalFees)}.`,
    ].join('\n\n');
  }

  // 5. Recipient / person / merchant fuzzy & alias-aware lookup (including receipts)
  const stopWords = new Set([
    'how', 'much', 'did', 'i', 'spend', 'spent', 'send', 'sent', 'pay', 'paid',
    'give', 'gave', 'transfer', 'transferred', 'receive', 'received', 'from',
    'what', 'who', 'was', 'were', 'the', 'and', 'for', 'with', 'total', 'show',
    'me', 'tell', 'about', 'all', 'transactions', 'money', 'to', 'in', 'on', 'of',
    'times', 'many', 'find', 'search', 'lookup', 'history', 'breakdown', 'my',
  ]);
  const queryWords = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  if (queryWords.length > 0) {
    const phrase = queryWords.join(' ');
    const breakdown = computeRecipientBreakdown(
      transactions,
      phrase,
      peopleProfiles
    );
    if (breakdown.matchingTransactions.length > 0) {
      const profileNote = breakdown.matchedProfile
        ? ` (Merged contact: ${breakdown.matchedProfile.displayName} · ${breakdown.expandedAliases.length} name${
            breakdown.expandedAliases.length === 1 ? '' : 's'
          })`
        : breakdown.expandedAliases.length > 1
        ? ` (Matched ${breakdown.expandedAliases.length} variations: ${breakdown.expandedAliases
            .slice(0, 3)
            .join(', ')})`
        : '';

      const lines = [
        `Found ${breakdown.matchingTransactions.length} matching transaction${
          breakdown.matchingTransactions.length === 1 ? '' : 's'
        } for "${phrase}"${profileNote}:`,
        `• Sent out: ${fmt(breakdown.totalSent)} (${breakdown.sentCount}× · avg ${fmt(
          breakdown.averageSent
        )}) · Received back: ${fmt(breakdown.totalReceived)} (${
          breakdown.receivedCount
        }×) · Net: ${fmt(breakdown.netSent)}`,
      ];

      if (breakdown.selfTransfersExcludedCount > 0) {
        lines.push(
          `• Excluded ${breakdown.selfTransfersExcludedCount} self/internal transfer${
            breakdown.selfTransfersExcludedCount === 1 ? '' : 's'
          } (${fmt(breakdown.selfTransfersExcludedTotal)}) from totals.`
        );
      }

      if (breakdown.byYear.length > 1) {
        lines.push(
          `• By year: ${breakdown.byYear
            .map((y) => `${y.year}: ${fmt(y.sent)} sent (${y.sentCount}×)`)
            .join(' · ')}`
        );
      }

      if (breakdown.identicalGroups.length > 0) {
        lines.push(
          `• Identical-amount transfers: ${breakdown.identicalGroups
            .slice(0, 2)
            .map(
              (g) =>
                `${fmt(g.amount)} × ${g.count}${
                  g.sameDayCount >= 2 ? ` (${g.sameDayCount} same-day)` : ''
                }`
            )
            .join(', ')}`
        );
      }

      lines.push(
        ...breakdown.matchingTransactions
          .slice(0, 6)
          .map(
            (m) =>
              `• ${m.date} — ${m.merchant}: ${
                m.type === 'credit' ? '+' : '-'
              }${fmt(m.amount)} (${m.category}${
                m.isSelfTransfer ? ' · self-transfer' : ''
              }${m.matchedReceipt ? ' · receipt matched' : ''})`
          )
      );
      return lines.join('\n');
    }
  }

  // 6. General executive brief fallback
  const topRecipients = metrics.allRecipients.slice(0, 4);
  return [
    `Summary across ${documents.length} source${
      documents.length === 1 ? '' : 's'
    } (${transactions.length} transactions):`,
    `• Total Inflows: ${fmt(metrics.totalInflows)}`,
    `• Total Outflows: ${fmt(metrics.totalOutflows)}`,
    `• Net Cashflow: ${fmt(metrics.netCashflow)} (Savings Rate: ${
      metrics.savingsRatePct !== null
        ? `${metrics.savingsRatePct.toFixed(1)}%`
        : 'N/A'
    })`,
    `• Bank Fees & Levies: ${fmt(metrics.totalFees)} · Open Findings: ${
      findings.length
    }`,
    topRecipients.length > 0
      ? `• Top recipients: ${topRecipients
          .map((r) => `${r.merchant} (${fmt(r.total)}, ${r.sentCount}×)`)
          .join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
