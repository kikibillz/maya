import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import dejaVuSansUrl from '../assets/fonts/DejaVuSans.ttf?url';
import dejaVuSansBoldUrl from '../assets/fonts/DejaVuSans-Bold.ttf?url';
import type {
  AuditFinding,
  AuditTransaction,
  BudgetPreferences,
  StatementDocument,
} from '../types/audit';
import {
  computeFinancialHealthAndRunway,
  computeMonthlySpikeDigest,
  computePaydayAndBudgets,
  computeTaxSummary,
  formatCurrency,
  type AuditMetricsSummary,
} from './auditAnalytics';

interface PdfDocWithTable extends jsPDF {
  lastAutoTable?: {
    finalY?: number;
  };
}

let cachedFontBase64: { normal: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function ensureUnicodeFonts(doc: jsPDF): Promise<string> {
  try {
    if (!cachedFontBase64) {
      const [regRes, boldRes] = await Promise.all([
        fetch(dejaVuSansUrl),
        fetch(dejaVuSansBoldUrl),
      ]);
      if (!regRes.ok || !boldRes.ok) {
        throw new Error('Font asset fetch failed');
      }
      const [regBuf, boldBuf] = await Promise.all([
        regRes.arrayBuffer(),
        boldRes.arrayBuffer(),
      ]);
      cachedFontBase64 = {
        normal: arrayBufferToBase64(regBuf),
        bold: arrayBufferToBase64(boldBuf),
      };
    }

    doc.addFileToVFS('DejaVuSans.ttf', cachedFontBase64.normal);
    doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
    doc.addFileToVFS('DejaVuSans-Bold.ttf', cachedFontBase64.bold);
    doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
    doc.setFont('DejaVuSans', 'normal');
    return 'DejaVuSans';
  } catch {
    doc.setFont('helvetica', 'normal');
    return 'helvetica';
  }
}

function safePdfText(value: string, fontFamily: string): string {
  if (fontFamily === 'DejaVuSans') return value;
  return value
    .replace(/₦/g, 'NGN ')
    .replace(/→/g, '->')
    .replace(/—/g, '-')
    .replace(/·/g, '|')
    .replace(/×/g, 'x');
}

function formatReviewStatus(status?: AuditFinding['reviewStatus']): string {
  switch (status) {
    case 'legit':
      return 'Confirmed Legit';
    case 'disputed':
      return 'Flagged for Dispute';
    case 'cancel_sub':
      return 'Plan to Cancel';
    default:
      return 'Pending Review';
  }
}

function formatSeverityLabel(severity: AuditFinding['severity']): string {
  if (severity === 'critical') return 'Action Needed';
  if (severity === 'warning') return 'Worth Checking';
  return 'Healthy';
}

export interface ExportAuditPdfParams {
  metrics: AuditMetricsSummary;
  documents: StatementDocument[];
  findings: AuditFinding[];
  transactions: AuditTransaction[];
  selectedYear: string;
  budgetPrefs?: BudgetPreferences;
}

export async function exportAuditReportToPdf({
  metrics,
  documents,
  findings,
  transactions,
  selectedYear,
  budgetPrefs,
}: ExportAuditPdfParams): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  }) as PdfDocWithTable;

  const fontFamily = await ensureUnicodeFonts(doc);
  const t = (text: string) => safePdfText(text, fontFamily);
  const fmt = (amount: number, currency = metrics.primaryCurrency) =>
    t(formatCurrency(amount, currency));

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  const cur = metrics.primaryCurrency || 'NGN';
  const periodTag = selectedYear === 'all' ? 'All Years' : `Year ${selectedYear}`;
  const generatedLabel = new Date().toLocaleString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Top Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(17);
  doc.text(t('Meridian Audit — Financial Summary & Findings Report'), marginX, 36);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text(
    t(
      `Timeframe: ${periodTag}  ·  ${documents.length} source${
        documents.length === 1 ? '' : 's'
      }  ·  ${transactions.length} transactions  ·  Currency: ${cur}`
    ),
    marginX,
    56
  );
  doc.text(t(`Generated: ${generatedLabel}`), marginX, 72);

  let cursorY = 108;

  // Executive Summary KPI Cards (4-column grid)
  doc.setTextColor(15, 23, 42);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(11.5);
  doc.text(t('Executive Cashflow Summary'), marginX, cursorY);
  cursorY += 12;

  const gap = 10;
  const cardWidth = (contentWidth - gap * 3) / 4;
  const cardHeight = 62;

  const kpiCards = [
    {
      label: 'Money In',
      value: fmt(metrics.totalInflows, cur),
      sub: `${documents.length} source${documents.length === 1 ? '' : 's'}`,
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'Money Out',
      value: fmt(metrics.totalOutflows, cur),
      sub: `Fees: ${fmt(metrics.totalFees, cur)}`,
      accent: [51, 65, 85] as [number, number, number],
    },
    {
      label: 'Net Saved',
      value: `${metrics.netCashflow >= 0 ? '+' : ''}${fmt(metrics.netCashflow, cur)}`,
      sub:
        metrics.savingsRatePct !== null
          ? `${metrics.savingsRatePct.toFixed(1)}% savings rate`
          : 'No payroll inflows',
      accent:
        metrics.netCashflow >= 0
          ? ([29, 78, 216] as [number, number, number])
          : ([220, 38, 38] as [number, number, number]),
    },
    {
      label: 'Potential Savings',
      value: fmt(metrics.recoverableSavings, cur),
      sub: `${metrics.pendingReviewCount} pending review`,
      accent: [180, 83, 9] as [number, number, number],
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, cardWidth, cardHeight, 6, 6, 'FD');

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(t(card.label), x + 9, cursorY + 16);

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(card.accent[0], card.accent[1], card.accent[2]);
    doc.text(t(card.value), x + 9, cursorY + 35, { maxWidth: cardWidth - 18 });

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(t(card.sub), x + 9, cursorY + 51, { maxWidth: cardWidth - 18 });
  });

  cursorY += cardHeight + 22;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 50) {
      doc.addPage();
      cursorY = 44;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(48);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(t(title), marginX, cursorY);
    if (subtitle) {
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(t(subtitle), marginX, cursorY + 13);
      cursorY += 22;
    } else {
      cursorY += 12;
    }
  };

  // Section 1: Audit Findings & Money Leaks
  drawSectionHeading(
    `Audit Findings & Review Queue (${findings.length})`,
    'Flagged duplicates, bank fees, subscription price hikes, and reconciliation checks'
  );

  if (findings.length === 0) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(t(`No anomalies or audit findings recorded for ${periodTag}.`), marginX, cursorY + 8);
    cursorY += 24;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 6,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.5,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      columnStyles: {
        0: { cellWidth: 74 },
        1: { cellWidth: 68 },
        2: { cellWidth: 78, halign: 'right' },
        3: { cellWidth: 'auto' },
        4: { cellWidth: 76 },
      },
      head: [[t('Priority'), t('Type'), t('Impact'), t('Finding & Explanation'), t('Status')]],
      body: findings.map((f) => [
        t(formatSeverityLabel(f.severity)),
        t(f.kind.charAt(0).toUpperCase() + f.kind.slice(1)),
        f.impactAmount != null ? fmt(f.impactAmount, f.currency || cur) : t('—'),
        t(`${f.title}\n${f.detail}`),
        t(formatReviewStatus(f.reviewStatus)),
      ]),
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) {
          const raw = String(data.cell.raw ?? '');
          if (raw.includes('Action Needed')) {
            data.cell.styles.textColor = [185, 28, 28];
            data.cell.styles.fontStyle = 'bold';
          } else if (raw.includes('Worth Checking')) {
            data.cell.styles.textColor = [180, 83, 9];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [4, 120, 87];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 2: Connected Statements & Feeds
  if (documents.length > 0) {
    drawSectionHeading(
      `Connected Statements & Feeds (${documents.length})`,
      'Account opening/closing balances and statement reconciliation verification'
    );

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'striped',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 148 },
        1: { cellWidth: 80 },
        2: { halign: 'right', cellWidth: 74 },
        3: { halign: 'right', cellWidth: 74 },
        4: { halign: 'right', cellWidth: 74 },
        5: { cellWidth: 'auto' },
      },
      head: [[t('Bank / Source'), t('Period'), t('Opening'), t('Closing'), t('Net Change'), t('Status')]],
      body: documents.map((d) => {
        const net = d.computedInflows - d.computedOutflows;
        const status =
          d.openingBalance == null || d.closingBalance == null
            ? 'Mail receipt feed'
            : d.reconciled
            ? 'Balanced'
            : `Diff ${fmt(d.reconciliationDelta ?? 0, d.currency)}`;
        return [
          t(
            `${d.bankName}${d.accountSuffix ? ` •••• ${d.accountSuffix}` : ''}\n${d.fileName} (${d.transactionCount} txns)`
          ),
          t(d.periodLabel),
          d.openingBalance != null ? fmt(d.openingBalance, d.currency) : t('—'),
          d.closingBalance != null ? fmt(d.closingBalance, d.currency) : t('—'),
          t(`${net >= 0 ? '+' : ''}${fmt(net, d.currency)}`),
          t(status),
        ];
      }),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 3: Monthly Cashflow Pulse
  if (metrics.monthlyBuckets.length > 0) {
    drawSectionHeading('Monthly Money Pulse', 'Inflows, outflows, and net cashflow per month');
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'striped',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      head: [[t('Month'), t('Money In'), t('Money Out'), t('Net Cashflow'), t('Transactions')]],
      body: metrics.monthlyBuckets.map((b) => [
        t(b.label),
        fmt(b.inflows, cur),
        fmt(b.outflows, cur),
        t(`${b.net >= 0 ? '+' : ''}${fmt(b.net, cur)}`),
        t(String(b.count)),
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 4: Spending Categories
  if (metrics.categoryBreakdown.length > 0) {
    drawSectionHeading('Where Your Money Went', 'Outgoing spending grouped by category');
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'striped',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
      },
      head: [[t('Category'), t('Transactions'), t('Share of Outflows'), t('Total Spent')]],
      body: metrics.categoryBreakdown.map((c) => [
        t(c.category),
        t(String(c.count)),
        t(`${c.sharePct.toFixed(1)}%`),
        fmt(c.total, cur),
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 5: Top Recipients & Payees
  if (metrics.topRecipients.length > 0) {
    drawSectionHeading(
      'Top Recipients & Payees Sent',
      'Total outgoing amounts and transfer counts per person or merchant'
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'striped',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      head: [[t('Recipient / Payee'), t('Type'), t('Times Sent'), t('Total Sent'), t('Last Date')]],
      body: metrics.topRecipients.map((r) => [
        t(r.merchant),
        t(r.isTransfer ? 'Transfer / Person' : r.category),
        t(`${r.sentCount}x`),
        fmt(r.total, cur),
        t(r.lastDate),
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 6: Bills & Subscriptions
  if (metrics.subscriptions.length > 0) {
    drawSectionHeading(
      'Bills & Subscription Radar',
      'Recurring payments and detected billing rate increases'
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'striped',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      head: [[t('Merchant'), t('Occurrences'), t('Latest Charge'), t('Annualized Cost'), t('Price Change')]],
      body: metrics.subscriptions.map((s) => [
        t(s.merchant),
        t(String(s.occurrences)),
        fmt(s.latestAmount, cur),
        fmt(s.annualizedCost, cur),
        s.deltaAmount !== null && s.deltaAmount > 0
          ? t(`Up +${fmt(s.deltaAmount, cur)}`)
          : t('Stable'),
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 7: Tax & Business-vs-Personal Breakdown
  const taxSummary = computeTaxSummary(transactions);
  if (taxSummary.businessCount > 0 || taxSummary.taxDeductibleCount > 0) {
    drawSectionHeading(
      'Business & Tax Breakdown',
      'Tagged business inflows, deductible expenses, and personal spending'
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.5,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
      },
      head: [[t('Classification'), t('Tagged Items'), t('Amount')]],
      body: [
        [t('Business Inflows'), t(String(taxSummary.businessCount)), fmt(taxSummary.businessInflows, cur)],
        [t('Business Expenses'), t('-'), fmt(taxSummary.businessExpenses, cur)],
        [t('Tax-Deductible Expenses'), t(String(taxSummary.taxDeductibleCount)), fmt(taxSummary.taxDeductibleExpenses, cur)],
        [t('Personal Outflows'), t(String(taxSummary.personalCount)), fmt(taxSummary.personalOutflows, cur)],
        [
          t('Net Business / Deductible Position'),
          t('-'),
          t(`${taxSummary.netBusinessPosition >= 0 ? '+' : ''}${fmt(taxSummary.netBusinessPosition, cur)}`),
        ],
      ],
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 8: Monthly Category Budget Caps
  if (budgetPrefs) {
    const budgetSummary = computePaydayAndBudgets(transactions, budgetPrefs);
    if (budgetSummary.categoryProgress.length > 0) {
      drawSectionHeading(
        `Monthly Category Budgets (${budgetSummary.activeMonthLabel})`,
        `Payday day ${budgetSummary.paydayDay} · ${budgetSummary.daysUntilPayday} days left · Safe spend ${fmt(budgetSummary.safeToSpendPerDay, cur)}/day`
      );
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        theme: 'striped',
        styles: {
          font: fontFamily,
          fontSize: 8,
          cellPadding: 5.5,
          textColor: [30, 41, 59],
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
        },
        head: [[t('Category'), t('Monthly Cap'), t('Spent'), t('Usage'), t('Status')]],
        body: budgetSummary.categoryProgress.map((item) => [
          t(item.category),
          fmt(item.cap, cur),
          fmt(item.spent, cur),
          t(`${item.pct.toFixed(0)}%`),
          t(
            item.status === 'exceeded'
              ? 'Over Cap'
              : item.status === 'warning'
              ? 'Near Cap'
              : 'On Track'
          ),
        ]),
      });
      cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
    }

    // Section 9: Financial Health Score, Cash Runway & Savings Goal
    const health = computeFinancialHealthAndRunway(
      metrics,
      documents,
      budgetSummary,
      budgetPrefs
    );
    drawSectionHeading(
      `Financial Health Score (${health.healthScore}/100 · ${health.healthGrade})`,
      health.topRecommendation
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        font: fontFamily,
        fontSize: 8,
        cellPadding: 5.5,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.5,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
      },
      head: [[t('Health & Runway Metric'), t('Value')]],
      body: [
        [t('Liquid Cash Balance (Latest Statements)'), fmt(health.estimatedCashBalance, cur)],
        [t('Average Monthly Burn Rate'), fmt(health.monthlyBurnRate, cur)],
        [
          t('Emergency Cash Runway'),
          t(health.runwayMonths !== null ? `${health.runwayMonths.toFixed(1)} months` : '—'),
        ],
        [
          t(`Savings Goal (${health.goalMonths} months target)`),
          fmt(health.goalTarget, cur),
        ],
        [
          t('Required Monthly Savings vs Current Avg'),
          t(
            `${fmt(health.requiredMonthlySavings, cur)}/mo vs ${fmt(
              health.currentAvgMonthlySavings,
              cur
            )}/mo`
          ),
        ],
      ],
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 20;
  }

  // Section 10: Month-over-Month Digest & Weekday vs Weekend Split
  const spikeDigest = computeMonthlySpikeDigest(transactions);
  if (spikeDigest) {
    const momDesc = spikeDigest.prevMonthLabel
      ? `${spikeDigest.latestMonthLabel} vs ${spikeDigest.prevMonthLabel}: ${
          spikeDigest.momDeltaAmount >= 0 ? '+' : ''
        }${fmt(spikeDigest.momDeltaAmount, cur)} (${
          spikeDigest.momDeltaPct !== null
            ? `${spikeDigest.momDeltaPct >= 0 ? '+' : ''}${spikeDigest.momDeltaPct.toFixed(1)}%`
            : 'N/A'
        }) · Weekend spend share: ${spikeDigest.weekendSharePct.toFixed(0)}%`
      : `${spikeDigest.latestMonthLabel} · Weekend spend share: ${spikeDigest.weekendSharePct.toFixed(0)}%`;

    drawSectionHeading('What Changed This Month?', momDesc);
    if (spikeDigest.topCategoryMovers.length > 0) {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        theme: 'striped',
        styles: {
          font: fontFamily,
          fontSize: 8,
          cellPadding: 5.5,
          textColor: [30, 41, 59],
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
        },
        head: [[t('Category Mover'), t('Previous Month'), t('Latest Month'), t('Change')]],
        body: spikeDigest.topCategoryMovers.map((m) => [
          t(m.category),
          fmt(m.prev, cur),
          fmt(m.latest, cur),
          t(`${m.delta >= 0 ? '+' : ''}${fmt(m.delta, cur)}`),
        ]),
      });
    }
  }

  // Add page numbers & footer to all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      t('Meridian Audit · Generated locally in your browser'),
      marginX,
      pageHeight - 20
    );
    doc.text(
      t(`Page ${i} of ${totalPages}`),
      pageWidth - marginX,
      pageHeight - 20,
      { align: 'right' }
    );
  }

  const yearSlug = selectedYear === 'all' ? 'all-years' : selectedYear;
  const dateSlug = new Date().toISOString().slice(0, 10);
  doc.save(`meridian-audit-report-${yearSlug}-${dateSlug}.pdf`);
}
