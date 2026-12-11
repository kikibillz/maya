import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  Sparkles,
  X,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import type {
  AuditFinding,
  AuditTransaction,
  StatementDocument,
} from '../types/audit';
import {
  computeWrappedSummary,
  extractAvailableMonths,
  extractAvailableYears,
  formatCompactCurrency,
  formatCurrency,
  type WrappedGranularity,
  type WrappedSummary,
} from '../lib/auditAnalytics';
import { BitmojiAvatar, type BitmojiPersonaId } from './BitmojiCoach';

interface MoneyWrappedModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: AuditTransaction[];
  findings: AuditFinding[];
  documents: StatementDocument[];
  initialGranularity?: WrappedGranularity;
  initialPeriodKey?: string;
  coachPersona?: BitmojiPersonaId;
  privacyBlurred?: boolean;
  onInspectPeriodInLedger?: (periodKey: string, granularity: WrappedGranularity) => void;
}

const SLIDE_COUNT = 7;
const AUTO_ADVANCE_MS = 6500;

const SLIDE_PALETTES = [
  'from-slate-900 via-slate-900 to-blue-950 text-white',
  'from-emerald-950 via-slate-900 to-emerald-900 text-white',
  'from-indigo-950 via-slate-900 to-blue-900 text-white',
  'from-amber-950 via-slate-900 to-orange-950 text-white',
  'from-slate-950 via-slate-900 to-slate-800 text-white',
  'from-rose-950 via-slate-900 to-slate-900 text-white',
  'from-slate-950 via-blue-950 to-emerald-950 text-white',
];

function downloadWrappedCardPng(summary: WrappedSummary, isBlurred: boolean): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const mask = (text: string) => (isBlurred ? '₦••••••' : text);

  // Clean dark editorial background
  const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.55, '#172554');
  grad.addColorStop(1, '#064e3b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle top accent bar
  ctx.fillStyle = '#34d399';
  ctx.fillRect(72, 72, 96, 6);

  // Brand & Period Header
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `MERIDIAN AUDIT · ${summary.granularity === 'monthly' ? 'MONTHLY' : 'YEARLY'} WRAPPED`,
    72,
    126
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 62px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(summary.periodLabel, 72, 206);

  // Persona Block
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(72, 254, 936, 210, 28);
  ctx.fill();

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '600 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText('YOUR MONEY PERSONA', 110, 308);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(summary.persona.title, 110, 366);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 24px "DM Sans", system-ui, sans-serif';
  ctx.fillText(summary.persona.highlightStat, 110, 418);

  // 2x2 Key Stats Grid
  const drawStatBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    val: string,
    sub: string,
    accent: string
  ) => {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px "DM Sans", system-ui, sans-serif';
    ctx.fillText(label, x + 32, y + 52);

    ctx.fillStyle = accent;
    ctx.font = '700 38px "JetBrains Mono", monospace';
    ctx.fillText(val, x + 32, y + 114);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '400 21px "DM Sans", system-ui, sans-serif';
    ctx.fillText(sub.slice(0, 32), x + 32, y + 162);
  };

  const cur = summary.currency;
  drawStatBox(
    72,
    504,
    450,
    200,
    'MONEY IN',
    mask(formatCompactCurrency(summary.totalInflows, cur)),
    `${summary.creditCount} credit entries`,
    '#34d399'
  );
  drawStatBox(
    558,
    504,
    450,
    200,
    'MONEY OUT',
    mask(formatCompactCurrency(summary.totalOutflows, cur)),
    `${summary.debitCount} debit transactions`,
    '#f8fafc'
  );
  drawStatBox(
    72,
    732,
    450,
    200,
    '#1 CATEGORY',
    summary.topCategories[0]
      ? mask(formatCompactCurrency(summary.topCategories[0].total, cur))
      : '—',
    summary.topCategories[0]?.category ?? 'No debits',
    '#fbbf24'
  );
  drawStatBox(
    558,
    732,
    450,
    200,
    'MOST SENT TO',
    summary.topPersonTransfer
      ? `${summary.topPersonTransfer.sentCount}× sends`
      : '—',
    summary.topPersonTransfer?.merchant ?? 'No transfers',
    '#60a5fa'
  );

  // Top Payees Footer Box
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.beginPath();
  ctx.roundRect(72, 968, 936, 260, 24);
  ctx.fill();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText('TOP CATEGORIES & PAYEES', 110, 1020);

  summary.topCategories.slice(0, 3).forEach((c, idx) => {
    const rowY = 1074 + idx * 48;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 24px "DM Sans", system-ui, sans-serif';
    ctx.fillText(`${idx + 1}. ${c.category}`, 110, rowY);

    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 24px "JetBrains Mono", monospace';
    ctx.fillText(
      `${mask(formatCompactCurrency(c.total, cur))} (${c.sharePct.toFixed(0)}%)`,
      680,
      rowY
    );
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `Generated by Meridian Audit · ${summary.transactionCount} transactions across ${summary.activeDaysCount} active days`,
    72,
    1290
  );

  const link = document.createElement('a');
  link.download = `meridian-money-wrapped-${summary.periodKey}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const MoneyWrappedModal: React.FC<MoneyWrappedModalProps> = ({
  isOpen,
  onClose,
  transactions,
  findings,
  documents,
  initialGranularity = 'monthly',
  initialPeriodKey,
  coachPersona = 'maya',
  privacyBlurred = false,
  onInspectPeriodInLedger,
}) => {
  const availableMonths = useMemo(
    () => extractAvailableMonths(transactions),
    [transactions]
  );
  const availableYears = useMemo(
    () => extractAvailableYears(transactions),
    [transactions]
  );

  const [granularity, setGranularity] =
    useState<WrappedGranularity>(initialGranularity);
  const [periodKey, setPeriodKey] = useState<string>(() => {
    if (initialPeriodKey) return initialPeriodKey;
    return availableMonths[0]?.key || availableYears[0] || 'all';
  });
  const [slideIdx, setSlideIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const shouldReduceMotion = useReducedMotion();

  // Sync valid periodKey when modal opens or granularity changes
  useEffect(() => {
    if (!isOpen) return;
    setGranularity(initialGranularity);
    if (
      initialPeriodKey &&
      initialPeriodKey !== 'all' &&
      ((initialGranularity === 'monthly' &&
        availableMonths.some((m) => m.key === initialPeriodKey)) ||
        (initialGranularity === 'yearly' &&
          availableYears.includes(initialPeriodKey)))
    ) {
      setPeriodKey(initialPeriodKey);
    } else if (initialGranularity === 'monthly') {
      setPeriodKey(availableMonths[0]?.key || 'all');
    } else {
      setPeriodKey(availableYears[0] || 'all');
    }
    setSlideIdx(0);
    setIsPlaying(true);
  }, [isOpen, initialGranularity, initialPeriodKey, availableMonths, availableYears]);

  const handleGranularitySwitch = (next: WrappedGranularity) => {
    setGranularity(next);
    if (next === 'monthly') {
      setPeriodKey(availableMonths[0]?.key || 'all');
    } else {
      setPeriodKey(availableYears[0] || 'all');
    }
    setSlideIdx(0);
  };

  const summary = useMemo(
    () =>
      computeWrappedSummary(
        transactions,
        findings,
        documents,
        granularity,
        periodKey
      ),
    [transactions, findings, documents, granularity, periodKey]
  );

  // Auto-advance timer when playing
  useEffect(() => {
    if (!isOpen || !isPlaying || shouldReduceMotion) return;
    if (slideIdx >= SLIDE_COUNT - 1) return;
    const timer = window.setTimeout(() => {
      setSlideIdx((prev) => Math.min(SLIDE_COUNT - 1, prev + 1));
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, isPlaying, slideIdx, shouldReduceMotion]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') {
        setIsPlaying(false);
        setSlideIdx((prev) => Math.min(SLIDE_COUNT - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setIsPlaying(false);
        setSlideIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const blur = privacyBlurred ? 'privacy-blur' : '';
  const paletteClass = SLIDE_PALETTES[slideIdx] ?? SLIDE_PALETTES[0];
  const cur = summary?.currency || 'NGN';

  const periodOptions =
    granularity === 'monthly'
      ? availableMonths
      : availableYears.map((y) => ({
          key: y,
          label: `Full Year ${y}`,
          txCount: transactions.filter((t) => t.date.startsWith(y)).length,
        }));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Money Wrapped interactive story"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 backdrop-blur-md sm:p-6"
    >
      <div className="relative flex h-[92dvh] max-h-[760px] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl sm:h-full sm:rounded-3xl">
        {/* Top Story Controls & Progress Bars */}
        <div className="relative z-20 flex flex-col gap-2.5 bg-slate-950/60 px-4 pt-3.5 pb-2.5 backdrop-blur-md sm:gap-3 sm:px-5 sm:pt-4 sm:pb-3">
          {/* Segmented Progress Track */}
          <div className="grid grid-cols-7 gap-1.5" role="tablist" aria-label="Wrapped slides">
            {Array.from({ length: SLIDE_COUNT }, (_, idx) => {
              const isPast = idx < slideIdx;
              const isCurrent = idx === slideIdx;
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Slide ${idx + 1} of ${SLIDE_COUNT}`}
                  onClick={() => {
                    setSlideIdx(idx);
                    setIsPlaying(false);
                  }}
                  className="h-1.5 overflow-hidden rounded-full bg-white/20 focus:outline-none"
                >
                  {isPast ? (
                    <div className="h-full w-full bg-white" />
                  ) : isCurrent ? (
                    <motion.div
                      key={`prog-${slideIdx}-${isPlaying}`}
                      initial={{ scaleX: isPlaying && !shouldReduceMotion ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={
                        isPlaying && !shouldReduceMotion
                          ? { duration: AUTO_ADVANCE_MS / 1000, ease: 'linear' }
                          : { duration: 0.2 }
                      }
                      style={{ transformOrigin: 'left center' }}
                      className="h-full w-full bg-emerald-400"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Granularity Toggle + Period Selector + Playback/Close */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => handleGranularitySwitch('monthly')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    granularity === 'monthly'
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => handleGranularitySwitch('yearly')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    granularity === 'yearly'
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Yearly
                </button>
              </div>

              <label className="inline-flex max-w-[165px] sm:max-w-none items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-white">
                <Calendar className="h-3 w-3 shrink-0 text-emerald-300" />
                <select
                  aria-label="Select Wrapped period"
                  value={periodKey}
                  onChange={(e) => {
                    setPeriodKey(e.target.value);
                    setSlideIdx(0);
                  }}
                  className="min-w-0 truncate bg-transparent font-medium text-white focus:outline-none"
                >
                  {periodOptions.length === 0 ? (
                    <option value="all" className="text-slate-900">
                      All Data
                    </option>
                  ) : (
                    periodOptions.map((opt) => (
                      <option
                        key={opt.key}
                        value={opt.key}
                        className="text-slate-900"
                      >
                        {opt.label}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Money Wrapped"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Story Slide Content Area */}
        <div
          className={`relative flex-1 overflow-y-auto bg-gradient-to-br px-4 py-5 transition-colors duration-500 sm:px-6 sm:py-6 ${paletteClass}`}
        >
          {!summary ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm text-slate-300">
                No transactions found for this period yet. Upload a statement or choose another month or year.
              </p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${periodKey}-${slideIdx}`}
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 14, scale: 0.98 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: -10, scale: 0.98 }
                }
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex h-full flex-col justify-between gap-5"
              >
                {/* SLIDE 0: THE BIG PICTURE */}
                {slideIdx === 0 && (
                  <div className="flex flex-col gap-5 my-auto">
                    <div className="flex items-center gap-3">
                      <BitmojiAvatar
                        persona={coachPersona}
                        mood="celebrate"
                        size="md"
                        alt="Financial coach celebrating your Money Wrapped"
                      />
                      <div>
                        <p className="text-xs font-semibold tracking-wide text-emerald-300 uppercase">
                          {summary.granularity === 'monthly'
                            ? 'Monthly Money Wrapped'
                            : 'Yearly Money Wrapped'}
                        </p>
                        <h3 className="text-2xl font-bold tracking-tight text-white">
                          {summary.periodLabel}
                        </h3>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 sm:p-5">
                      <span className="text-xs text-slate-300">
                        Net Cashflow Retained
                      </span>
                      <p
                        className={`mt-1 break-words font-mono text-2xl sm:text-4xl font-bold tracking-tight tabular-nums ${blur} ${
                          summary.netSaved >= 0
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {summary.netSaved >= 0 ? '+' : ''}
                        {formatCurrency(summary.netSaved, cur)}
                      </p>
                      <p className="mt-2 text-xs text-slate-200">
                        {summary.savingsRatePct !== null
                          ? `You kept ${summary.savingsRatePct.toFixed(1)}% of your inflows across ${summary.transactionCount} tracked transactions over ${summary.activeDaysCount} active days.`
                          : `Tracked across ${summary.transactionCount} transactions over ${summary.activeDaysCount} active days.`}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                        <span className="text-xs text-slate-300">Money In</span>
                        <p className={`mt-1 font-mono text-lg font-semibold text-emerald-300 tabular-nums ${blur}`}>
                          +{formatCompactCurrency(summary.totalInflows, cur)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {summary.creditCount} credit alerts
                        </p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                        <span className="text-xs text-slate-300">Money Out</span>
                        <p className={`mt-1 font-mono text-lg font-semibold text-white tabular-nums ${blur}`}>
                          -{formatCompactCurrency(summary.totalOutflows, cur)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {summary.debitCount} debit moves
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* SLIDE 1: TOP CATEGORIES */}
                {slideIdx === 1 && (
                  <div className="flex flex-col gap-5 my-auto">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-emerald-300 uppercase">
                        Your #1 Spending Focus
                      </p>
                      <h3 className="mt-1 text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                        {summary.topCategories[0]?.category || 'No Debits Yet'}
                      </h3>
                      {summary.topCategories[0] && (
                        <p className={`mt-2 text-sm text-slate-200 font-mono tabular-nums ${blur}`}>
                          {formatCurrency(summary.topCategories[0].total, cur)} ·{' '}
                          {summary.topCategories[0].sharePct.toFixed(1)}% of all spending
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-3">
                      {summary.topCategories.map((cat, idx) => (
                        <div
                          key={cat.category}
                          className="rounded-2xl border border-white/15 bg-black/25 p-4"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-white">
                              #{idx + 1} {cat.category}
                            </span>
                            <span className={`font-mono font-semibold text-emerald-300 tabular-nums ${blur}`}>
                              {formatCurrency(cat.total, cur)}
                            </span>
                          </div>
                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
                            <motion.div
                              initial={shouldReduceMotion ? false : { scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: 0.45, delay: idx * 0.08 }}
                              style={{
                                transformOrigin: 'left center',
                                width: `${Math.min(100, Math.max(4, cat.sharePct))}%`,
                              }}
                              className="h-full rounded-full bg-emerald-400"
                            />
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-300 font-mono tabular-nums">
                            <span>{cat.count} transactions</span>
                            <span>{cat.sharePct.toFixed(1)}% share</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* SLIDE 2: TOP RECIPIENTS / MOST SENT TO */}
                {slideIdx === 2 && (
                  <div className="flex flex-col gap-5 my-auto">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-blue-300 uppercase">
                        Your Most Sent To
                      </p>
                      <h3 className="mt-1 text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                        {summary.topPersonTransfer?.merchant || 'No Payees Recorded'}
                      </h3>
                      {summary.topPersonTransfer && (
                        <p className={`mt-2 text-sm text-blue-100 font-mono tabular-nums ${blur}`}>
                          Sent {summary.topPersonTransfer.sentCount}{' '}
                          {summary.topPersonTransfer.sentCount === 1 ? 'time' : 'times'} ·{' '}
                          {formatCurrency(summary.topPersonTransfer.total, cur)}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-black/25 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                        Top 5 Payees & Merchants
                      </p>
                      {summary.topPayees.length === 0 ? (
                        <p className="py-4 text-xs text-slate-400">
                          No outgoing payments in this period.
                        </p>
                      ) : (
                        summary.topPayees.map((p, idx) => (
                          <div
                            key={p.merchant}
                            className="flex items-center justify-between gap-3 border-b border-white/10 py-2 last:border-b-0 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="font-mono text-slate-400 tabular-nums">
                                0{idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-white">
                                  {p.merchant}
                                </p>
                                <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                                  {p.sentCount}× sent · {p.category}
                                </p>
                              </div>
                            </div>
                            <span className={`shrink-0 font-mono font-semibold text-white tabular-nums ${blur}`}>
                              {formatCurrency(p.total, cur)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* SLIDE 3: SPEND RHYTHM & PEAK DAY */}
                {slideIdx === 3 && (
                  <div className="flex flex-col gap-5 my-auto">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-amber-300 uppercase">
                        Your Spending Rhythm
                      </p>
                      <h3 className="mt-1 text-3xl font-bold tracking-tight text-white">
                        {summary.busiestDayOfWeek
                          ? `You spent most on ${summary.busiestDayOfWeek.dayName}`
                          : 'Steady Daily Spending'}
                      </h3>
                      {summary.busiestDayOfWeek && (
                        <p className={`mt-2 text-sm text-amber-100 font-mono tabular-nums ${blur}`}>
                          {summary.busiestDayOfWeek.sharePct.toFixed(0)}% of your outflows happened on{' '}
                          {summary.busiestDayOfWeek.dayName} ({formatCurrency(summary.busiestDayOfWeek.total, cur)})
                        </p>
                      )}
                    </div>

                    {summary.peakSpendDay && (
                      <div className="rounded-2xl border border-amber-300/30 bg-black/30 p-4">
                        <span className="text-xs text-amber-200">
                          Biggest Single Spend Day
                        </span>
                        <p className="mt-1 text-lg font-bold text-white">
                          {summary.peakSpendDay.formattedDate}
                        </p>
                        <p className={`mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums ${blur}`}>
                          {formatCurrency(summary.peakSpendDay.total, cur)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Across {summary.peakSpendDay.count}{' '}
                          {summary.peakSpendDay.count === 1 ? 'charge' : 'charges'} that day
                        </p>
                      </div>
                    )}

                    <div className="rounded-2xl border border-white/15 bg-black/25 p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-medium">
                          Weekday vs. Weekend Split
                        </span>
                        <span className="font-mono font-semibold text-amber-300 tabular-nums">
                          {summary.weekendSharePct.toFixed(0)}% weekend
                        </span>
                      </div>
                      <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-white/15">
                        <div
                          style={{
                            width: `${Math.max(5, 100 - summary.weekendSharePct)}%`,
                          }}
                          className="h-full bg-blue-400"
                        />
                        <div
                          style={{
                            width: `${Math.max(5, summary.weekendSharePct)}%`,
                          }}
                          className="h-full bg-amber-400"
                        />
                      </div>
                      <div className={`mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300 ${blur}`}>
                        <span>Mon–Fri: {formatCompactCurrency(summary.weekdayOutflows, cur)}</span>
                        <span>Sat–Sun: {formatCompactCurrency(summary.weekendOutflows, cur)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* SLIDE 4: BIGGEST MOMENTS & RECURRING */}
                {slideIdx === 4 && (
                  <div className="flex flex-col gap-4 my-auto">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-blue-300 uppercase">
                        Headliner Moments
                      </p>
                      <h3 className="mt-1 text-3xl font-bold tracking-tight text-white">
                        Your Biggest Moves
                      </h3>
                    </div>

                    {summary.largestSingleDebit && (
                      <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
                        <span className="text-xs text-slate-300">
                          Largest Single Expense
                        </span>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span className="truncate text-base font-semibold text-white">
                            {summary.largestSingleDebit.merchant}
                          </span>
                          <span className={`shrink-0 font-mono text-xl font-bold text-white tabular-nums ${blur}`}>
                            {formatCurrency(summary.largestSingleDebit.amount, cur)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-300">
                          {summary.largestSingleDebit.date} · {summary.largestSingleDebit.category}
                        </p>
                      </div>
                    )}

                    {summary.largestSingleCredit && (
                      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-950/40 p-4">
                        <span className="text-xs text-emerald-200">
                          Biggest Single Inflow
                        </span>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span className="truncate text-base font-semibold text-white">
                            {summary.largestSingleCredit.merchant}
                          </span>
                          <span className={`shrink-0 font-mono text-xl font-bold text-emerald-300 tabular-nums ${blur}`}>
                            +{formatCurrency(summary.largestSingleCredit.amount, cur)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-emerald-200/80">
                          {summary.largestSingleCredit.date}
                        </p>
                      </div>
                    )}

                    {summary.topSubscription && (
                      <div className="rounded-2xl border border-white/15 bg-black/30 p-4">
                        <span className="text-xs text-slate-300">
                          Top Recurring Subscription / Bill
                        </span>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span className="truncate text-base font-semibold text-white">
                            {summary.topSubscription.merchant}
                          </span>
                          <span className={`shrink-0 font-mono text-base font-bold text-blue-300 tabular-nums ${blur}`}>
                            ~{formatCurrency(summary.topSubscription.annualizedCost, cur)}/yr
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {summary.topSubscription.occurrences} charges tracked in this view
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* SLIDE 5: FEES, LEAKS & CLEANUP */}
                {slideIdx === 5 && (
                  <div className="flex flex-col gap-5 my-auto">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-rose-300 uppercase">
                        Audit & Fee Radar
                      </p>
                      <h3 className="mt-1 text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                        What Your Bank & Alerts Revealed
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/15 bg-black/30 p-4">
                        <span className="text-xs text-slate-300">
                          Bank Fees & Charges
                        </span>
                        <p className={`mt-1 font-mono text-2xl font-bold text-rose-300 tabular-nums ${blur}`}>
                          {formatCurrency(summary.totalFees, cur)}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          NIP fees, SMS alerts, stamp duty & maintenance
                        </p>
                      </div>

                      <div className="rounded-2xl border border-amber-300/30 bg-amber-950/30 p-4">
                        <span className="text-xs text-amber-200">
                          Potential Recovery Found
                        </span>
                        <p className={`mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums ${blur}`}>
                          {formatCurrency(summary.recoverableSavings, cur)}
                        </p>
                        <p className="mt-1 text-[11px] text-amber-100/80">
                          Flagged duplicates, avoidable fees & hikes
                        </p>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 text-xs text-slate-200">
                      <p className="font-semibold text-white">
                        Self-Transfer Guard Active
                      </p>
                      <p className={`mt-1 leading-relaxed text-slate-300 ${blur}`}>
                        {summary.selfTransfersExcludedCount > 0
                          ? `We automatically excluded ${summary.selfTransfersExcludedCount} internal transfer${
                              summary.selfTransfersExcludedCount === 1 ? '' : 's'
                            } (${formatCurrency(summary.selfTransfersExcludedTotal, cur)}) between your own accounts so your Wrapped reflects true spending.`
                          : 'Zero double-counted internal transfers inflated your totals for this period.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* SLIDE 6: PERSONA & SHAREABLE FINALE */}
                {slideIdx === 6 && (
                  <div className="flex flex-col gap-5 my-auto">
                    <div className="rounded-2xl border border-emerald-400/30 bg-white/10 p-5">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Your {summary.periodLabel} Money Persona</span>
                      </div>
                      <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                        {summary.persona.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                        {summary.persona.tagline}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
                        <span className="text-slate-400">Total Outflows</span>
                        <p className={`mt-1 font-mono text-base font-bold text-white tabular-nums ${blur}`}>
                          {formatCompactCurrency(summary.totalOutflows, cur)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
                        <span className="text-slate-400">#1 Category</span>
                        <p className="mt-1 truncate font-semibold text-emerald-300">
                          {summary.topCategories[0]?.category || '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
                        <span className="text-slate-400">#1 Payee</span>
                        <p className="mt-1 truncate font-semibold text-blue-300">
                          {summary.topPersonTransfer?.merchant || '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
                        <span className="text-slate-400">Highlight</span>
                        <p className={`mt-1 truncate font-mono font-semibold text-amber-300 ${blur}`}>
                          {summary.persona.highlightStat}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={() => downloadWrappedCardPng(summary, privacyBlurred)}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                      >
                        <Download className="h-4 w-4" />
                        Download Wrapped Card (PNG)
                      </button>

                      {onInspectPeriodInLedger && (
                        <button
                          type="button"
                          onClick={() => {
                            onInspectPeriodInLedger(summary.periodKey, summary.granularity);
                            onClose();
                          }}
                          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-medium text-white transition-colors hover:bg-white/20"
                        >
                          <span>View {summary.periodLabel} in Activity Ledger</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* Bottom Prev / Next Navigation Bar */}
        <div className="flex items-center justify-between border-t border-white/10 bg-slate-950/80 px-5 py-3 text-xs text-slate-300">
          <button
            type="button"
            disabled={slideIdx === 0}
            onClick={() => {
              setIsPlaying(false);
              setSlideIdx((prev) => Math.max(0, prev - 1));
            }}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 px-3 font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {slideIdx + 1} / {SLIDE_COUNT}
          </span>

          {slideIdx < SLIDE_COUNT - 1 ? (
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setSlideIdx((prev) => Math.min(SLIDE_COUNT - 1, prev + 1));
              }}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-white px-3.5 font-semibold text-slate-950 transition-colors hover:bg-slate-200"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSlideIdx(0);
                setIsPlaying(true);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-white/15 px-3.5 font-medium text-white transition-colors hover:bg-white/25"
            >
              <span>Replay</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
