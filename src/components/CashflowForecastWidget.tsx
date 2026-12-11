import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Compass, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  CashflowForecastSummary,
  ForecastScenario,
  MonthlyFlowBucket,
} from '../lib/auditAnalytics';
import { formatCompactCurrency, formatCurrency } from '../lib/auditAnalytics';

interface CashflowForecastWidgetProps {
  historicalBuckets: MonthlyFlowBucket[];
  forecast: CashflowForecastSummary | null;
  scenario: ForecastScenario;
  onScenarioChange: (scenario: ForecastScenario) => void;
  currency: string;
  privacyBlurred?: boolean;
}

interface TimelineNode {
  monthKey: string;
  label: string;
  isForecast: boolean;
  inflows: number;
  outflows: number;
  net: number;
  optimisticNet?: number;
  conservativeNet?: number;
  endingBalance?: number;
  seasonalFactor?: number;
  seasonalNote?: string;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(2)} ${p0.y.toFixed(2)}, ${midX.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

const SCENARIO_OPTIONS: Array<{ id: ForecastScenario; label: string }> = [
  { id: 'baseline', label: 'Baseline' },
  { id: 'lean', label: 'Lean (-15%)' },
  { id: 'high_velocity', label: 'Peak (+15%)' },
];

export const CashflowForecastWidget: React.FC<CashflowForecastWidgetProps> = ({
  historicalBuckets,
  forecast,
  scenario,
  onScenarioChange,
  currency,
  privacyBlurred = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const blur = privacyBlurred ? 'privacy-blur' : '';

  const nodes = useMemo<TimelineNode[]>(() => {
    if (!forecast) return [];
    const recentActuals = historicalBuckets.slice(-4).map((b) => ({
      monthKey: b.monthKey,
      label: b.label,
      isForecast: false,
      inflows: b.inflows,
      outflows: b.outflows,
      net: b.net,
    }));
    const projected = forecast.months.map((m) => ({
      monthKey: m.monthKey,
      label: m.label,
      isForecast: true,
      inflows: m.projectedInflows,
      outflows: m.projectedOutflows,
      net: m.projectedNet,
      optimisticNet: m.optimisticNet,
      conservativeNet: m.conservativeNet,
      endingBalance: m.projectedEndingBalance,
      seasonalFactor: m.seasonalOutflowFactor,
      seasonalNote: m.seasonalNote,
    }));
    return [...recentActuals, ...projected];
  }, [historicalBuckets, forecast]);

  if (!forecast || nodes.length === 0) {
    return null;
  }

  const chartHeight = 224;
  const chartWidth = Math.max(540, nodes.length * 88);
  const padLeft = 68;
  const padRight = 24;
  const padTop = 22;
  const padBottom = 34;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;
  const stepX = nodes.length > 1 ? innerW / (nodes.length - 1) : innerW;

  const allValues = nodes.flatMap((n) => [
    n.net,
    n.optimisticNet ?? n.net,
    n.conservativeNet ?? n.net,
    0,
  ]);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const spanPad = Math.max(1000, (rawMax - rawMin) * 0.16);
  const niceMin = rawMin < 0 ? rawMin - spanPad : Math.min(0, rawMin);
  const niceMax = rawMax + spanPad;
  const valRange = Math.max(1, niceMax - niceMin);

  const yFor = (val: number) =>
    padTop + innerH * (1 - (val - niceMin) / valRange);
  const xFor = (idx: number) =>
    nodes.length === 1 ? padLeft + innerW / 2 : padLeft + stepX * idx;

  const zeroY = yFor(0);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => niceMin + valRange * r);

  const actualCount = nodes.filter((n) => !n.isForecast).length;
  const splitBoundaryX =
    actualCount > 0 && actualCount < nodes.length
      ? (xFor(actualCount - 1) + xFor(actualCount)) / 2
      : null;

  const actualPoints = nodes
    .map((n, idx) => ({ x: xFor(idx), y: yFor(n.net), node: n }))
    .filter((p) => !p.node.isForecast);

  const forecastPoints = nodes
    .map((n, idx) => ({ x: xFor(idx), y: yFor(n.net), node: n }))
    .filter((p, idx) => p.node.isForecast || idx === actualCount - 1);

  const bandUpperPoints = nodes
    .map((n, idx) => ({
      x: xFor(idx),
      y: yFor(n.isForecast ? n.optimisticNet ?? n.net : n.net),
      isForecast: n.isForecast,
    }))
    .filter((p, idx) => p.isForecast || idx === actualCount - 1);

  const bandLowerPoints = nodes
    .map((n, idx) => ({
      x: xFor(idx),
      y: yFor(n.isForecast ? n.conservativeNet ?? n.net : n.net),
      isForecast: n.isForecast,
    }))
    .filter((p, idx) => p.isForecast || idx === actualCount - 1);

  const bandPath =
    bandUpperPoints.length >= 2
      ? `${buildSmoothPath(bandUpperPoints)} L ${[...bandLowerPoints]
          .reverse()
          .map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
          .join(' L ')} Z`
      : '';

  const actualPath = buildSmoothPath(actualPoints);
  const forecastPath = buildSmoothPath(forecastPoints);

  const activeIdx =
    hoveredIdx !== null
      ? Math.min(hoveredIdx, nodes.length - 1)
      : pinnedIdx !== null
      ? Math.min(pinnedIdx, nodes.length - 1)
      : null;
  const activeNode = activeIdx !== null ? nodes[activeIdx] : null;
  const activePctX = activeIdx !== null ? (xFor(activeIdx) / chartWidth) * 100 : 50;
  const alignRight = activePctX > 56;

  const animKey = `${scenario}:${nodes.map((n) => `${n.monthKey}-${Math.round(n.net)}`).join('|')}`;

  return (
    <motion.section
      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="flex min-w-0 flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header + Scenario Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Predictive 3-Month Cashflow Forecast
              </h2>
              <span className="text-xs text-slate-400 dark:text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {forecast.confidenceLabel} Signal
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Projected from recency-weighted transaction velocity, recurring bills & calendar seasonality
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Forecast spending scenario"
          className="inline-flex max-w-full flex-wrap items-center rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
        >
          {SCENARIO_OPTIONS.map((opt) => {
            const active = scenario === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onScenarioChange(opt.id)}
                className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Velocity & 3-Month Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            3-Month Projected Net
          </span>
          <p
            className={`mt-1 break-words font-mono text-lg sm:text-xl font-semibold tabular-nums ${blur} ${
              forecast.projectedTotalNet3Mo >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {forecast.projectedTotalNet3Mo >= 0 ? '+' : ''}
            {formatCurrency(forecast.projectedTotalNet3Mo, currency)}
          </p>
          <p className={`mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ${blur}`}>
            In: {formatCompactCurrency(forecast.projectedTotalInflows3Mo, currency)} · Out:{' '}
            {formatCompactCurrency(forecast.projectedTotalOutflows3Mo, currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Projected Cash in 90 Days
          </span>
          <p className={`mt-1 break-words font-mono text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}>
            {formatCurrency(forecast.projectedEndingBalance3Mo, currency)}
          </p>
          <p className={`mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ${blur}`}>
            From {formatCompactCurrency(forecast.startingCashBalance, currency)} est. liquid
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Daily Burn Velocity
          </span>
          <p className={`mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}>
            {formatCurrency(forecast.dailyBurnVelocity, currency)}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/day</span>
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {forecast.velocityTrendPct > 0 ? (
              <TrendingUp className="h-3 w-3 text-amber-600 dark:text-amber-400" />
            ) : (
              <TrendingDown className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>
              Spend trend: {forecast.velocityTrendPct >= 0 ? '+' : ''}
              {forecast.velocityTrendPct.toFixed(1)}%
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Fixed Recurring Baseline
          </span>
          <p className={`mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}>
            {formatCurrency(forecast.recurringMonthlyBaseline, currency)}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Scenario:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {SCENARIO_OPTIONS.find((s) => s.id === scenario)?.label}
            </span>
          </p>
        </div>
      </div>

      {/* Trajectory + Confidence Band SVG Chart */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-slate-900 dark:bg-slate-100" aria-hidden="true" />
              Actual Net Cashflow
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-0.5 w-4 border-t-2 border-dashed border-blue-600 dark:border-blue-400"
                aria-hidden="true"
              />
              Forecast Net Trajectory
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 rounded-xs bg-blue-500/20 dark:bg-blue-400/25" aria-hidden="true" />
              Confidence Range
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Hover or tap any month for seasonal multipliers & balance projection
          </span>
        </div>

        <div className="relative w-full min-w-0" onMouseLeave={() => setHoveredIdx(null)}>
          <div className="w-full overflow-x-auto">
            <svg
              key={animKey}
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              style={{ minWidth: `${Math.max(320, nodes.length * 62)}px` }}
              className="h-52 w-full select-none sm:h-56"
              role="img"
              aria-label="Actual and 3-month projected net cashflow trajectory chart"
            >
              <defs>
                <linearGradient id="forecastConfidenceFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0.06" />
                </linearGradient>
              </defs>

              {/* Y-axis Gridlines */}
              {yTicks.map((val, i) => {
                const y = yFor(val);
                const isZero = Math.abs(val) < valRange * 0.03;
                return (
                  <g key={i}>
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
                      className={`fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums ${blur}`}
                    >
                      {formatCompactCurrency(val, currency)}
                    </text>
                  </g>
                );
              })}

              {niceMin < 0 && (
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

              {/* Actuals vs Forecast Divider */}
              {splitBoundaryX !== null && (
                <g>
                  <line
                    x1={splitBoundaryX}
                    y1={padTop}
                    x2={splitBoundaryX}
                    y2={padTop + innerH}
                    strokeDasharray="3 3"
                    className="stroke-blue-300 dark:stroke-blue-800"
                    strokeWidth={1.2}
                  />
                  <text
                    x={splitBoundaryX + 6}
                    y={padTop + 10}
                    className="fill-blue-700 dark:fill-blue-400 text-[10px] font-medium"
                  >
                    Forecast →
                  </text>
                </g>
              )}

              {/* Confidence Range Band */}
              {bandPath && (
                <motion.path
                  d={bandPath}
                  fill="url(#forecastConfidenceFill)"
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: 0.2 }}
                />
              )}

              {/* Historical Actual Curve */}
              {actualPoints.length >= 2 && (
                <motion.path
                  d={actualPath}
                  fill="none"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  className="stroke-slate-900 dark:stroke-slate-200"
                  initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0.3 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                />
              )}

              {/* Forecast Trajectory Dashed Curve */}
              {forecastPoints.length >= 2 && (
                <motion.path
                  d={forecastPath}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                  className="dark:stroke-blue-400"
                  initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0.3 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.65, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                />
              )}

              {/* Interactive Hover Targets & Nodes */}
              {nodes.map((node, idx) => {
                const cx = xFor(idx);
                const cy = yFor(node.net);
                const isActive = activeIdx === idx;
                const hitWidth = Math.max(48, stepX * 0.85);
                return (
                  <g
                    key={node.monthKey}
                    tabIndex={0}
                    role="button"
                    aria-label={`${node.label} ${node.isForecast ? 'forecast' : 'actual'}: Net ${formatCurrency(node.net, currency)}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    onClick={() => setPinnedIdx((prev) => (prev === idx ? null : idx))}
                    className="cursor-pointer focus:outline-none"
                  >
                    <rect
                      x={cx - hitWidth / 2}
                      y={padTop}
                      width={hitWidth}
                      height={innerH}
                      rx={8}
                      className={
                        isActive
                          ? 'fill-slate-100/80 dark:fill-slate-800/70'
                          : 'fill-transparent'
                      }
                    />
                    {isActive && (
                      <line
                        x1={cx}
                        y1={padTop + 4}
                        x2={cx}
                        y2={padTop + innerH}
                        strokeDasharray="2 3"
                        className="stroke-slate-300 dark:stroke-slate-600"
                        strokeWidth={1}
                      />
                    )}
                    <motion.circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 5.5 : 4}
                      strokeWidth={2}
                      initial={shouldReduceMotion ? false : { scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{
                        duration: 0.3,
                        delay: Math.min(idx * 0.05 + 0.15, 0.5),
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      style={{
                        transformBox: 'fill-box',
                        transformOrigin: '50% 50%',
                      }}
                      className={
                        node.isForecast
                          ? node.net >= 0
                            ? 'fill-white stroke-blue-600 dark:fill-slate-900 dark:stroke-blue-400'
                            : 'fill-white stroke-red-600 dark:fill-slate-900 dark:stroke-red-400'
                          : 'fill-slate-900 stroke-white dark:fill-slate-100 dark:stroke-slate-900'
                      }
                    />
                    <text
                      x={cx}
                      y={chartHeight - 10}
                      textAnchor="middle"
                      className={`text-[11px] font-sans ${
                        isActive
                          ? 'fill-slate-900 dark:fill-white font-semibold'
                          : node.isForecast
                          ? 'fill-blue-700 dark:fill-blue-400 font-medium'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <AnimatePresence>
            {activeNode && (
              <motion.div
                key={activeNode.monthKey}
                role="status"
                aria-live="polite"
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 5, scale: 0.97 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 3, scale: 0.97 }
                }
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  left: alignRight
                    ? undefined
                    : `calc(${Math.min(68, Math.max(6, activePctX))}% + 8px)`,
                  right: alignRight
                    ? `calc(${Math.min(68, Math.max(6, 100 - activePctX))}% + 8px)`
                    : undefined,
                }}
                className="pointer-events-none absolute top-2 z-20 w-60 max-sm:left-2! max-sm:right-2! max-sm:w-auto! rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {activeNode.label}
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      activeNode.isForecast
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {activeNode.isForecast ? 'Projected' : 'Actual'}
                  </span>
                </div>

                <div className={`mt-2 flex flex-col gap-1 text-[11px] font-mono tabular-nums ${blur}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">Inflows</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      +{formatCurrency(activeNode.inflows, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">Outflows</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      -{formatCurrency(activeNode.outflows, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-1 dark:border-slate-800">
                    <span className="font-sans font-medium text-slate-700 dark:text-slate-300">
                      Net Flow
                    </span>
                    <span
                      className={`font-semibold ${
                        activeNode.net >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {activeNode.net >= 0 ? '+' : ''}
                      {formatCurrency(activeNode.net, currency)}
                    </span>
                  </div>
                  {activeNode.isForecast &&
                    activeNode.conservativeNet !== undefined &&
                    activeNode.optimisticNet !== undefined && (
                      <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="font-sans">Range</span>
                        <span>
                          {formatCompactCurrency(activeNode.conservativeNet, currency)} to{' '}
                          {formatCompactCurrency(activeNode.optimisticNet, currency)}
                        </span>
                      </div>
                    )}
                  {activeNode.isForecast && activeNode.endingBalance !== undefined && (
                    <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="font-sans">Est. End Cash</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatCompactCurrency(activeNode.endingBalance, currency)}
                      </span>
                    </div>
                  )}
                </div>

                {activeNode.isForecast && activeNode.seasonalNote && (
                  <p className="mt-2 border-t border-slate-100 pt-1.5 text-[10px] leading-snug text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {activeNode.seasonalNote}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* 3-Month Horizon Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {forecast.months.map((m, idx) => (
          <motion.div
            key={`${scenario}-${m.monthKey}`}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.3,
              delay: idx * 0.05,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/35"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {m.label}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {m.seasonalOutflowFactor >= 1 ? '+' : ''}
                {((m.seasonalOutflowFactor - 1) * 100).toFixed(0)}% seasonal
              </span>
            </div>

            <div className={`flex flex-col gap-1 text-xs font-mono tabular-nums ${blur}`}>
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-500 dark:text-slate-400">Est. Inflows</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  +{formatCurrency(m.projectedInflows, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-500 dark:text-slate-400">Est. Outflows</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  -{formatCurrency(m.projectedOutflows, currency)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between border-t border-slate-200/80 pt-1.5 dark:border-slate-700/70">
                <span className="font-sans font-medium text-slate-700 dark:text-slate-300">
                  Projected Net
                </span>
                <span
                  className={`font-semibold ${
                    m.projectedNet >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {m.projectedNet >= 0 ? '+' : ''}
                  {formatCurrency(m.projectedNet, currency)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="truncate">{m.seasonalNote}</span>
              <span className={`shrink-0 font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 ${blur}`}>
                Bal {formatCompactCurrency(m.projectedEndingBalance, currency)}
              </span>
            </div>
          </motion.div>
        ))}
      </div>
    </motion.section>
  );
};
