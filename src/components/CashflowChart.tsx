import React, { useState } from 'react';
import type { MonthlyFlowBucket } from '../lib/auditAnalytics';
import { formatCompactCurrency, formatCurrency } from '../lib/auditAnalytics';

interface CashflowChartProps {
  buckets: MonthlyFlowBucket[];
  currency: string;
  avgMonthlyInflow?: number;
  privacyBlurred?: boolean;
}

export const CashflowChart: React.FC<CashflowChartProps> = ({
  buckets,
  currency,
  avgMonthlyInflow = 0,
  privacyBlurred = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (buckets.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No dated transaction timeline available yet.
      </div>
    );
  }

  const maxVal = Math.max(
    10,
    avgMonthlyInflow,
    ...buckets.flatMap((b) => [b.inflows, b.outflows])
  );
  const niceMax = Math.ceil(maxVal * 1.15);

  const chartHeight = 224;
  const chartWidth = Math.max(480, buckets.length * 88);
  const padLeft = 64;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;
  const groupW = innerW / buckets.length;
  const barW = Math.min(24, Math.max(12, groupW * 0.28));

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const activeBucket =
    hoveredIdx !== null ? buckets[hoveredIdx] : buckets[buckets.length - 1];
  const paceLineY =
    avgMonthlyInflow > 0 ? padTop + innerH * (1 - avgMonthlyInflow / niceMax) : null;
  const blurClass = privacyBlurred ? 'privacy-blur' : '';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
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
              Avg Inflow Pace
            </span>
          )}
        </div>
        {activeBucket && (
          <div
            className={`flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums ${blurClass}`}
          >
            <span className="font-sans font-medium text-slate-900 dark:text-slate-100">
              {activeBucket.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400">
              +{formatCurrency(activeBucket.inflows, currency)}
            </span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-900 dark:text-slate-100">
              -{formatCurrency(activeBucket.outflows, currency)}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                activeBucket.net >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }
            >
              {activeBucket.net >= 0 ? '+' : ''}
              {formatCurrency(activeBucket.net, currency)}
            </span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-56 w-full min-w-[420px]"
          role="img"
          aria-label="Monthly inflows versus outflows chart"
        >
          {gridTicks.map((ratio) => {
            const y = padTop + innerH * (1 - ratio);
            const value = niceMax * ratio;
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
          })}

          {paceLineY !== null && (
            <line
              x1={padLeft}
              y1={paceLineY}
              x2={chartWidth - padRight}
              y2={paceLineY}
              strokeDasharray="4 4"
              className="stroke-slate-400 dark:stroke-slate-600"
              strokeWidth={1.2}
            />
          )}

          {buckets.map((bucket, idx) => {
            const centerX = padLeft + groupW * idx + groupW / 2;
            const inflowH = (bucket.inflows / niceMax) * innerH;
            const outflowH = (bucket.outflows / niceMax) * innerH;
            const inflowY = padTop + innerH - inflowH;
            const outflowY = padTop + innerH - outflowH;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={bucket.monthKey}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + groupW * idx + 4}
                  y={padTop}
                  width={Math.max(0, groupW - 8)}
                  height={innerH}
                  rx={6}
                  className={
                    isHovered
                      ? 'fill-slate-100 dark:fill-slate-800/70'
                      : 'fill-transparent'
                  }
                />
                <rect
                  x={centerX - barW - 2}
                  y={inflowY}
                  width={barW}
                  height={Math.max(2, inflowH)}
                  rx={3}
                  className="fill-emerald-600 dark:fill-emerald-500"
                />
                <rect
                  x={centerX + 2}
                  y={outflowY}
                  width={barW}
                  height={Math.max(2, outflowH)}
                  rx={3}
                  className="fill-slate-900 dark:fill-blue-500"
                />
                <text
                  x={centerX}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  className={`text-[11px] font-sans ${
                    isHovered
                      ? 'fill-slate-900 dark:fill-white font-semibold'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }`}
                >
                  {bucket.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
