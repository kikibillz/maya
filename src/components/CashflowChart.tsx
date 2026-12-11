import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { MonthlyFlowBucket } from '../lib/auditAnalytics';
import { formatCompactCurrency, formatCurrency } from '../lib/auditAnalytics';

interface CashflowChartProps {
  buckets: MonthlyFlowBucket[];
  currency: string;
  avgMonthlyInflow?: number;
  privacyBlurred?: boolean;
}

type ChartMode = 'bars' | 'net_trend';

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(2)} ${p0.y.toFixed(2)}, ${midX.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

export const CashflowChart: React.FC<CashflowChartProps> = ({
  buckets,
  currency,
  avgMonthlyInflow = 0,
  privacyBlurred = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>('bars');
  const shouldReduceMotion = useReducedMotion();

  const bucketsKey = useMemo(
    () => `${chartMode}:${buckets.map((b) => `${b.monthKey}-${Math.round(b.inflows)}-${Math.round(b.outflows)}`).join('|')}`,
    [buckets, chartMode]
  );

  if (buckets.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No dated transaction timeline available yet.
      </div>
    );
  }

  const activeIdx =
    hoveredIdx !== null
      ? Math.min(hoveredIdx, buckets.length - 1)
      : pinnedIdx !== null
      ? Math.min(pinnedIdx, buckets.length - 1)
      : null;

  const summaryBucket =
    activeIdx !== null ? buckets[activeIdx] : buckets[buckets.length - 1];

  const chartHeight = 236;
  const chartWidth = Math.max(500, buckets.length * 88);
  const padLeft = 68;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 36;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;
  const groupW = innerW / buckets.length;
  const barW = Math.min(24, Math.max(12, groupW * 0.28));

  // Scale for Grouped Bars Mode
  const maxBarVal = Math.max(
    10,
    avgMonthlyInflow,
    ...buckets.flatMap((b) => [b.inflows, b.outflows])
  );
  const niceBarMax = Math.ceil(maxBarVal * 1.15);
  const barTicks = [0, 0.25, 0.5, 0.75, 1];
  const paceLineY =
    avgMonthlyInflow > 0
      ? padTop + innerH * (1 - avgMonthlyInflow / niceBarMax)
      : null;

  // Scale for Net Trend Mode (supports positive and negative net cashflow)
  const netValues = buckets.map((b) => b.net);
  const rawNetMin = Math.min(0, ...netValues);
  const rawNetMax = Math.max(0, ...netValues);
  const netPad = Math.max(100, (rawNetMax - rawNetMin) * 0.16 || 100);
  const niceNetMin = rawNetMin < 0 ? rawNetMin - netPad : 0;
  const niceNetMax = rawNetMax + netPad;
  const netRange = Math.max(1, niceNetMax - niceNetMin);
  const netYForValue = (v: number) =>
    padTop + innerH * (1 - (v - niceNetMin) / netRange);
  const zeroY = netYForValue(0);

  const netPoints = buckets.map((b, idx) => ({
    x: padLeft + groupW * idx + groupW / 2,
    y: netYForValue(b.net),
    bucket: b,
  }));
  const netLinePath = buildSmoothPath(netPoints);
  const netAreaPath =
    netPoints.length > 0
      ? `${netLinePath} L ${netPoints[netPoints.length - 1].x.toFixed(2)} ${zeroY.toFixed(2)} L ${netPoints[0].x.toFixed(2)} ${zeroY.toFixed(2)} Z`
      : '';

  const netTicks = [0, 0.25, 0.5, 0.75, 1].map(
    (ratio) => niceNetMin + netRange * ratio
  );

  const blurClass = privacyBlurred ? 'privacy-blur' : '';

  // Tooltip anchoring
  const tooltipBucket = activeIdx !== null ? buckets[activeIdx] : null;
  const prevBucket =
    activeIdx !== null && activeIdx > 0 ? buckets[activeIdx - 1] : null;
  const tooltipCenterX =
    activeIdx !== null ? padLeft + groupW * activeIdx + groupW / 2 : 0;
  const tooltipPctX = (tooltipCenterX / chartWidth) * 100;
  const alignRightSide = tooltipPctX > 56;

  const momOutflowDelta =
    tooltipBucket && prevBucket
      ? tooltipBucket.outflows - prevBucket.outflows
      : null;
  const savingsRatePct =
    tooltipBucket && tooltipBucket.inflows > 0
      ? (tooltipBucket.net / tooltipBucket.inflows) * 100
      : null;
  const pacePct =
    tooltipBucket && avgMonthlyInflow > 0
      ? (tooltipBucket.outflows / avgMonthlyInflow) * 100
      : null;

  const handleGroupKeyDown = (
    e: React.KeyboardEvent<SVGGElement>,
    idx: number
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setPinnedIdx((prev) => (prev === idx ? null : idx));
    } else if (e.key === 'Escape') {
      setPinnedIdx(null);
      setHoveredIdx(null);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Top Legend, Mode Toggle & Active Readout */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          {/* Interactive Chart Mode Switcher */}
          <div
            role="tablist"
            aria-label="Cashflow chart mode"
            className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={chartMode === 'bars'}
              onClick={() => setChartMode('bars')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'bars'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              In vs. Out
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={chartMode === 'net_trend'}
              onClick={() => setChartMode('net_trend')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'net_trend'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Net Trend
            </button>
          </div>

          {chartMode === 'bars' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                Money In
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs bg-slate-800 dark:bg-blue-500"
                  aria-hidden="true"
                />
                Money Out
              </span>
              {paceLineY !== null && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-0.5 w-3.5 border-t border-dashed border-slate-400 dark:border-slate-500"
                    aria-hidden="true"
                  />
                  Avg Inflow
                </span>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" />
              Monthly Net Cashflow
            </span>
          )}
        </div>

        {summaryBucket && (
          <div
            className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums ${blurClass}`}
          >
            <span className="font-sans font-medium text-slate-900 dark:text-slate-100">
              {summaryBucket.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400">
              +{formatCurrency(summaryBucket.inflows, currency)}
            </span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-900 dark:text-slate-100">
              -{formatCurrency(summaryBucket.outflows, currency)}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                summaryBucket.net >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }
            >
              {summaryBucket.net >= 0 ? '+' : ''}
              {formatCurrency(summaryBucket.net, currency)}
            </span>
          </div>
        )}
      </div>

      {/* Interactive Chart Viewport with Floating Tooltip */}
      <div
        className="relative w-full min-w-0"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <div className="w-full overflow-x-auto">
          <svg
            key={bucketsKey}
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            style={{ minWidth: `${Math.max(300, buckets.length * 64)}px` }}
            className="h-52 w-full select-none sm:h-60"
            role="img"
            aria-label={
              chartMode === 'bars'
                ? 'Monthly inflows versus outflows bar chart'
                : 'Monthly net cashflow trend line chart'
            }
          >
            <defs>
              <linearGradient id="meridianNetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Gridlines & Y-Axis Labels */}
            {chartMode === 'bars'
              ? barTicks.map((ratio) => {
                  const y = padTop + innerH * (1 - ratio);
                  const value = niceBarMax * ratio;
                  return (
                    <g key={ratio}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={chartWidth - padRight}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        className={`fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums ${blurClass}`}
                      >
                        {formatCompactCurrency(value, currency)}
                      </text>
                    </g>
                  );
                })
              : netTicks.map((val, idx) => {
                  const y = netYForValue(val);
                  const isZero = Math.abs(val) < netRange * 0.03;
                  return (
                    <g key={idx}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={chartWidth - padRight}
                        y2={y}
                        className={
                          isZero
                            ? 'stroke-slate-300 dark:stroke-slate-700'
                            : 'stroke-slate-200 dark:stroke-slate-800'
                        }
                        strokeWidth={isZero ? 1.2 : 1}
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        className={`fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums ${blurClass}`}
                      >
                        {formatCompactCurrency(val, currency)}
                      </text>
                    </g>
                  );
                })}

            {/* Zero baseline for Net Trend mode if not aligned with tick */}
            {chartMode === 'net_trend' && niceNetMin < 0 && (
              <line
                x1={padLeft}
                y1={zeroY}
                x2={chartWidth - padRight}
                y2={zeroY}
                strokeDasharray="3 3"
                className="stroke-slate-400 dark:stroke-slate-600"
                strokeWidth={1}
              />
            )}

            {/* Avg Inflow Pace Line */}
            {chartMode === 'bars' && paceLineY !== null && (
              <motion.line
                x1={padLeft}
                y1={paceLineY}
                x2={chartWidth - padRight}
                y2={paceLineY}
                strokeDasharray="4 4"
                className="stroke-slate-400 dark:stroke-slate-600"
                strokeWidth={1.2}
                initial={shouldReduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4, delay: 0.25 }}
              />
            )}

            {/* Net Trend Area & Smooth Path */}
            {chartMode === 'net_trend' && netPoints.length > 0 && (
              <>
                <motion.path
                  d={netAreaPath}
                  fill="url(#meridianNetAreaGrad)"
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.55, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.path
                  d={netLinePath}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="dark:stroke-blue-400"
                  initial={
                    shouldReduceMotion ? false : { pathLength: 0, opacity: 0.3 }
                  }
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                />
              </>
            )}

            {/* Month Columns, Interactive Hit Targets, Bars / Trend Nodes */}
            {buckets.map((bucket, idx) => {
              const centerX = padLeft + groupW * idx + groupW / 2;
              const inflowH = Math.max(
                2,
                (bucket.inflows / niceBarMax) * innerH
              );
              const outflowH = Math.max(
                2,
                (bucket.outflows / niceBarMax) * innerH
              );
              const inflowY = padTop + innerH - inflowH;
              const outflowY = padTop + innerH - outflowH;
              const netY = netYForValue(bucket.net);
              const isActive = activeIdx === idx;
              const isDimmed = activeIdx !== null && activeIdx !== idx;
              const staggerDelay = Math.min(idx * 0.055, 0.45);

              return (
                <g
                  key={bucket.monthKey}
                  tabIndex={0}
                  role="button"
                  aria-label={`${bucket.label}: In ${formatCurrency(
                    bucket.inflows,
                    currency
                  )}, Out ${formatCurrency(
                    bucket.outflows,
                    currency
                  )}, Net ${formatCurrency(bucket.net, currency)}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  onClick={() =>
                    setPinnedIdx((prev) => (prev === idx ? null : idx))
                  }
                  onKeyDown={(e) => handleGroupKeyDown(e, idx)}
                  className="cursor-pointer focus:outline-none"
                >
                  {/* Hover/Focus Highlight Column */}
                  <rect
                    x={padLeft + groupW * idx + 4}
                    y={padTop}
                    width={Math.max(0, groupW - 8)}
                    height={innerH}
                    rx={8}
                    className={`transition-colors duration-150 ${
                      isActive
                        ? 'fill-slate-100/90 dark:fill-slate-800/75'
                        : 'fill-transparent'
                    }`}
                  />

                  {/* Subtle Vertical Crosshair Line when Active */}
                  {isActive && (
                    <line
                      x1={centerX}
                      y1={padTop + 4}
                      x2={centerX}
                      y2={padTop + innerH}
                      strokeDasharray="2 3"
                      className="stroke-slate-300 dark:stroke-slate-600"
                      strokeWidth={1}
                    />
                  )}

                  {chartMode === 'bars' ? (
                    <>
                      <motion.rect
                        x={centerX - barW - 2}
                        y={inflowY}
                        width={barW}
                        height={inflowH}
                        rx={3.5}
                        initial={
                          shouldReduceMotion
                            ? false
                            : { scaleY: 0, opacity: 0.25 }
                        }
                        animate={{
                          scaleY: 1,
                          opacity: isDimmed ? 0.52 : 1,
                        }}
                        transition={{
                          scaleY: {
                            duration: 0.55,
                            delay: staggerDelay,
                            ease: [0.16, 1, 0.3, 1],
                          },
                          opacity: { duration: 0.2 },
                        }}
                        style={{
                          transformBox: 'fill-box',
                          transformOrigin: '50% 100%',
                        }}
                        className="fill-emerald-600 dark:fill-emerald-500"
                      />
                      <motion.rect
                        x={centerX + 2}
                        y={outflowY}
                        width={barW}
                        height={outflowH}
                        rx={3.5}
                        initial={
                          shouldReduceMotion
                            ? false
                            : { scaleY: 0, opacity: 0.25 }
                        }
                        animate={{
                          scaleY: 1,
                          opacity: isDimmed ? 0.52 : 1,
                        }}
                        transition={{
                          scaleY: {
                            duration: 0.55,
                            delay: staggerDelay + 0.04,
                            ease: [0.16, 1, 0.3, 1],
                          },
                          opacity: { duration: 0.2 },
                        }}
                        style={{
                          transformBox: 'fill-box',
                          transformOrigin: '50% 100%',
                        }}
                        className="fill-slate-900 dark:fill-blue-500"
                      />
                    </>
                  ) : (
                    <>
                      {isActive && (
                        <circle
                          cx={centerX}
                          cy={netY}
                          r={10}
                          className={
                            bucket.net >= 0
                              ? 'fill-blue-500/15 dark:fill-blue-400/20'
                              : 'fill-red-500/15 dark:fill-red-400/20'
                          }
                        />
                      )}
                      <motion.circle
                        cx={centerX}
                        cy={netY}
                        r={isActive ? 5.5 : 4}
                        strokeWidth={2}
                        initial={
                          shouldReduceMotion ? false : { scale: 0, opacity: 0 }
                        }
                        animate={{ scale: 1, opacity: isDimmed ? 0.6 : 1 }}
                        transition={{
                          duration: 0.35,
                          delay: 0.25 + staggerDelay,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        style={{
                          transformBox: 'fill-box',
                          transformOrigin: '50% 50%',
                        }}
                        className={
                          bucket.net >= 0
                            ? 'fill-white stroke-blue-600 dark:fill-slate-900 dark:stroke-blue-400'
                            : 'fill-white stroke-red-600 dark:fill-slate-900 dark:stroke-red-400'
                        }
                      />
                    </>
                  )}

                  {/* X-Axis Month Label */}
                  <motion.text
                    x={centerX}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.3,
                      delay: staggerDelay,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`text-[11px] font-sans transition-colors ${
                      isActive
                        ? 'fill-slate-900 dark:fill-white font-semibold'
                        : 'fill-slate-500 dark:fill-slate-400'
                    }`}
                  >
                    {bucket.label}
                  </motion.text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Floating Interactive Tooltip Card */}
        <AnimatePresence>
          {tooltipBucket && activeIdx !== null && (
            <motion.div
              key={tooltipBucket.monthKey}
              role="status"
              aria-live="polite"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 6, scale: 0.97 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 4, scale: 0.97 }
              }
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              style={{
                left: alignRightSide ? undefined : `calc(${Math.min(68, Math.max(8, tooltipPctX))}% + 8px)`,
                right: alignRightSide ? `calc(${Math.min(68, Math.max(8, 100 - tooltipPctX))}% + 8px)` : undefined,
              }}
              className="pointer-events-none absolute top-2 z-20 w-56 max-sm:left-2! max-sm:right-2! max-sm:w-auto! rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {tooltipBucket.label}
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    tooltipBucket.net >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {tooltipBucket.net >= 0 ? 'Net Surplus' : 'Net Deficit'}
                </span>
              </div>

              <div className={`mt-2 flex flex-col gap-1 text-[11px] font-mono tabular-nums ${blurClass}`}>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-slate-500 dark:text-slate-400">
                    Money In
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    +{formatCurrency(tooltipBucket.inflows, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-slate-500 dark:text-slate-400">
                    Money Out
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    -{formatCurrency(tooltipBucket.outflows, currency)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between border-t border-slate-100 pt-1 dark:border-slate-800">
                  <span className="font-sans font-medium text-slate-700 dark:text-slate-300">
                    Net Flow
                  </span>
                  <span
                    className={`font-semibold ${
                      tooltipBucket.net >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {tooltipBucket.net >= 0 ? '+' : ''}
                    {formatCurrency(tooltipBucket.net, currency)}
                  </span>
                </div>
              </div>

              {(savingsRatePct !== null || momOutflowDelta !== null || pacePct !== null) && (
                <div className={`mt-2 flex flex-col gap-0.5 border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400 font-mono tabular-nums ${blurClass}`}>
                  {savingsRatePct !== null && (
                    <div className="flex items-center justify-between">
                      <span className="font-sans">Savings Rate</span>
                      <span>{savingsRatePct.toFixed(1)}%</span>
                    </div>
                  )}
                  {momOutflowDelta !== null && prevBucket && (
                    <div className="flex items-center justify-between">
                      <span className="font-sans">vs {prevBucket.label} Spend</span>
                      <span
                        className={
                          momOutflowDelta <= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {momOutflowDelta >= 0 ? '+' : ''}
                        {formatCompactCurrency(momOutflowDelta, currency)}
                      </span>
                    </div>
                  )}
                  {pacePct !== null && (
                    <div className="flex items-center justify-between">
                      <span className="font-sans">Spend vs Avg Inflow</span>
                      <span>{pacePct.toFixed(0)}%</span>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
