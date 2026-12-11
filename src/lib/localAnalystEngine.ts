import {
  computeFinancialHealthAndRunway,
  computeMonthlySpikeDigest,
  computePaydayAndBudgets,
  computeTaxSummary,
  formatCurrency,
  type AuditMetricsSummary,
} from './auditAnalytics';
import type {
  AuditFinding,
  AuditTransaction,
  BudgetPreferences,
  StatementDocument,
} from '../types/audit';

export function answerAnalystQuestionLocally(params: {
  question: string;
  metrics: AuditMetricsSummary;
  documents: StatementDocument[];
  findings: AuditFinding[];
  transactions: AuditTransaction[];
  budgetPrefs: BudgetPreferences;
}): string {
  const { question, metrics, documents, findings, transactions, budgetPrefs } =
    params;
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

  // 5. Recipient / merchant keyword search inside the question
  const keywords = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        ![
          'how',
          'much',
          'did',
          'spend',
          'spent',
          'send',
          'sent',
          'what',
          'who',
          'was',
          'the',
          'and',
          'for',
          'with',
          'total',
          'show',
          'tell',
          'about',
          'all',
          'transactions',
          'money',
        ].includes(w)
    );

  if (keywords.length > 0) {
    const matches = transactions.filter((t) => {
      const hay = `${t.merchant} ${t.description} ${t.category}`.toLowerCase();
      return keywords.some((kw) => hay.includes(kw));
    });
    if (matches.length > 0) {
      const debits = matches
        .filter((m) => m.type === 'debit' && !m.isSelfTransfer)
        .reduce((s, m) => s + m.amount, 0);
      const credits = matches
        .filter((m) => m.type === 'credit' && !m.isSelfTransfer)
        .reduce((s, m) => s + m.amount, 0);
      return [
        `Found ${matches.length} matching transaction${
          matches.length === 1 ? '' : 's'
        }:`,
        `• Total debits: ${fmt(debits)} · Total credits: ${fmt(credits)}`,
        ...matches
          .slice(0, 6)
          .map(
            (m) =>
              `• ${m.date} — ${m.merchant}: ${
                m.type === 'credit' ? '+' : '-'
              }${fmt(m.amount)} (${m.category})`
          ),
      ].join('\n');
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
    `• Net Cashflow: ${fmt(metrics.netCashflow)} (Savings Rate: ${metrics.savingsRatePct}%)`,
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
