import { useState } from 'react';
import { ComputedMonthRow, ThresholdSettings } from '../types/salary';
import { formatCompactINR, formatINR, formatPct } from '../utils/formatters';

interface TurnoverVsSalaryChartProps {
  rows: ComputedMonthRow[];
  settings: ThresholdSettings;
  selectedMonthId: string | null;
  onSelectMonth: (monthEntry: ComputedMonthRow) => void;
}

export function TurnoverVsSalaryChart({
  rows,
  settings,
  selectedMonthId,
  onSelectMonth,
}: TurnoverVsSalaryChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [metricView, setMetricView] = useState<'net' | 'tSalary'>('net');

  const maxMoney = Math.max(
    100000,
    ...rows.map((r) => Math.max(r.turnover, r.netSalary))
  );
  const yMoneyMax = Math.ceil(maxMoney / 500000) * 500000;

  const pctValues = rows
    .map((r) => (metricView === 'net' ? r.netSalaryPct : r.tSalaryPct))
    .filter((v): v is number => v !== null);
  const maxPctObserved = Math.max(settings.netTargetPct + 10, ...pctValues, 30);
  const yPctMax = Math.ceil(maxPctObserved / 10) * 10;

  const chartWidth = 880;
  const chartHeight = 320;
  const padLeft = 64;
  const padRight = 52;
  const padTop = 26;
  const padBottom = 38;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const slotW = plotW / rows.length;
  const barW = Math.min(20, slotW * 0.28);

  const moneyToY = (val: number) =>
    padTop + plotH - Math.min(1, Math.max(0, val / yMoneyMax)) * plotH;

  const pctToY = (pct: number) =>
    padTop + plotH - Math.min(1, Math.max(0, pct / yPctMax)) * plotH;

  const lineSegments: Array<Array<{ x: number; y: number; pct: number; idx: number }>> = [];
  let currentSeg: Array<{ x: number; y: number; pct: number; idx: number }> = [];

  rows.forEach((row, idx) => {
    const pct = metricView === 'net' ? row.netSalaryPct : row.tSalaryPct;
    if (pct !== null) {
      currentSeg.push({
        x: padLeft + idx * slotW + slotW / 2,
        y: pctToY(pct),
        pct,
        idx,
      });
    } else if (currentSeg.length > 0) {
      lineSegments.push(currentSeg);
      currentSeg = [];
    }
  });
  if (currentSeg.length > 0) {
    lineSegments.push(currentSeg);
  }

  const targetLineY = pctToY(settings.netTargetPct);
  const moneyTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMoneyMax * t);
  const activeHoverRow = hoveredIndex !== null ? rows[hoveredIndex] : null;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0f1e36] dark:text-white">
            Monthly Turnover vs Salary Outflow & % Trend
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Click any month bar to edit figures · Target ceiling set at{' '}
            <span className="font-mono font-semibold text-[#0f1e36] dark:text-slate-200 tabular-nums">
              {settings.netTargetPct}%
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setMetricView('net')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              metricView === 'net'
                ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                : 'text-slate-600 hover:text-[#0f1e36] dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Net Salary %
          </button>
          <button
            type="button"
            onClick={() => setMetricView('tSalary')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              metricView === 'tSalary'
                ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                : 'text-slate-600 hover:text-[#0f1e36] dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            T.Salary %
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#0f1e36] dark:bg-blue-400" aria-hidden="true" />
          <span>Monthly Turnover</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#94a3b8] dark:bg-teal-400" aria-hidden="true" />
          <span>{metricView === 'net' ? 'Net Salary' : 'T.Salary'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 bg-[#84cc16]" aria-hidden="true" />
          <span>{metricView === 'net' ? 'Net Salary %' : 'T.Salary %'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-red-500" aria-hidden="true" />
          <span>Target Cap ({settings.netTargetPct}%)</span>
        </div>
      </div>

      <div className="relative mt-4 flex-1 w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Monthly Turnover vs Salary Outflow and Percentage Trend Chart"
        >
          {/* Horizontal gridlines */}
          {moneyTicks.map((tickVal, i) => {
            const y = moneyToY(tickVal);
            const pctTick = (yPctMax * i) / 4;
            return (
              <g key={tickVal}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {formatCompactINR(tickVal)}
                </text>
                <text
                  x={chartWidth - padRight + 10}
                  y={y + 4}
                  textAnchor="start"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {pctTick.toFixed(0)}%
                </text>
              </g>
            );
          })}

          {/* Target threshold dashed line */}
          <line
            x1={padLeft}
            y1={targetLineY}
            x2={chartWidth - padRight}
            y2={targetLineY}
            stroke="#ef4444"
            strokeWidth="1.25"
            strokeDasharray="5 4"
            opacity="0.8"
          />

          {/* Bars per month */}
          {rows.map((row, idx) => {
            const cx = padLeft + idx * slotW + slotW / 2;
            const salaryVal = metricView === 'net' ? row.netSalary : row.tSalary;
            const turnoverY = moneyToY(row.turnover);
            const salaryY = moneyToY(salaryVal);
            const baseY = padTop + plotH;
            const isHovered = hoveredIndex === idx;
            const isSelected = selectedMonthId === row.id;

            return (
              <g
                key={row.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
                onClick={() => onSelectMonth(row)}
              >
                <rect
                  x={padLeft + idx * slotW + 2}
                  y={padTop}
                  width={slotW - 4}
                  height={plotH}
                  rx={8}
                  className={
                    isHovered || isSelected
                      ? 'fill-slate-100 dark:fill-slate-800/80'
                      : 'fill-transparent'
                  }
                />

                <rect
                  x={cx - barW - 2}
                  y={turnoverY}
                  width={barW}
                  height={Math.max(2, baseY - turnoverY)}
                  rx={4}
                  className={
                    row.turnover > 0
                      ? 'fill-[#0f1e36] dark:fill-blue-400'
                      : 'fill-slate-200 dark:fill-slate-800'
                  }
                  opacity={isHovered || isSelected ? 1 : 0.92}
                />

                <rect
                  x={cx + 2}
                  y={salaryY}
                  width={barW}
                  height={Math.max(2, baseY - salaryY)}
                  rx={4}
                  className={
                    salaryVal > 0
                      ? 'fill-[#94a3b8] dark:fill-teal-400'
                      : 'fill-slate-200 dark:fill-slate-800'
                  }
                  opacity={isHovered || isSelected ? 1 : 0.92}
                />

                <text
                  x={cx}
                  y={chartHeight - 12}
                  textAnchor="middle"
                  className={`text-[11px] font-medium ${
                    isHovered || isSelected
                      ? 'fill-[#0f1e36] dark:fill-[#c4f934] font-bold'
                      : 'fill-slate-600 dark:fill-slate-400'
                  }`}
                >
                  {row.month.split('-')[0]}
                </text>
              </g>
            );
          })}

          {/* Percentage Trend Line */}
          {lineSegments.map((seg, segIdx) => (
            <g key={segIdx} pointerEvents="none">
              {seg.length > 1 && (
                <polyline
                  fill="none"
                  className="stroke-amber-600 dark:stroke-amber-400"
                  strokeWidth="2.25"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={seg.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                />
              )}
              {seg.map((pt) => {
                const overCap = pt.pct > settings.netTargetPct;
                return (
                  <g key={pt.idx}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={hoveredIndex === pt.idx ? 5.5 : 4}
                      className={`${
                        overCap
                          ? 'fill-red-600 dark:fill-red-400'
                          : 'fill-amber-600 dark:fill-amber-400'
                      } stroke-white dark:stroke-slate-900`}
                      strokeWidth="2"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 10}
                      textAnchor="middle"
                      className={`font-mono text-[10px] font-semibold tabular-nums ${
                        overCap
                          ? 'fill-red-700 dark:fill-red-400'
                          : 'fill-amber-800 dark:fill-amber-300'
                      }`}
                    >
                      {pt.pct.toFixed(1)}%
                    </text>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>

        {/* Inspection bar below chart on hover */}
        <div className="mt-3 flex min-h-[42px] flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          {activeHoverRow ? (
            <>
              <div className="font-semibold text-slate-900 dark:text-white">
                {activeHoverRow.month}
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                <span>Turnover: {formatINR(activeHoverRow.turnover, false)}</span>
                <span>
                  T.Salary: {formatINR(activeHoverRow.tSalary, false)} (
                  {formatPct(activeHoverRow.tSalaryPct, 1)})
                </span>
                <span>D.Salary: {formatINR(activeHoverRow.dSalary, false)}</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  Net: {formatINR(activeHoverRow.netSalary, false)} (
                  {formatPct(activeHoverRow.netSalaryPct, 2)})
                </span>
              </div>
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              Hover over any month to inspect turnover, T.Salary, D.Salary, and Net Salary % breakdown.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
