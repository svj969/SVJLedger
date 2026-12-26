import { useState } from 'react';
import { ComputedMonthRow, ThresholdSettings } from '../types/salary';
import { formatCompactINR, formatINR, formatPct } from '../utils/formatters';

interface DepartmentSplitPanelProps {
  rows: ComputedMonthRow[];
  grandTotal: ComputedMonthRow;
  settings: ThresholdSettings;
}

export function DepartmentSplitPanel({
  rows,
  grandTotal,
  settings,
}: DepartmentSplitPanelProps) {
  const [selectedScope, setSelectedScope] = useState<string>('grand-total');

  const activeRow =
    selectedScope === 'grand-total'
      ? grandTotal
      : rows.find((r) => r.id === selectedScope) ?? grandTotal;

  const categories = [
    {
      key: 'staff',
      label: 'Staff Salary',
      amount: activeRow.staffSalary,
      pctOfSales: activeRow.staffPct,
      barColor: 'bg-blue-700 dark:bg-blue-500',
      strokeHex: '#1d4ed8',
      dotColor: 'bg-blue-700 dark:bg-blue-500',
    },
    {
      key: 'bihari',
      label: 'Bihari Salary',
      amount: activeRow.bihariSalary,
      pctOfSales: activeRow.bihariPct,
      barColor: 'bg-teal-600 dark:bg-teal-400',
      strokeHex: '#0d9488',
      dotColor: 'bg-teal-600 dark:bg-teal-400',
    },
    {
      key: 'bengali',
      label: 'Bengali Salary',
      amount: activeRow.bengaliSalary,
      pctOfSales: activeRow.bengaliPct,
      barColor: 'bg-sky-600 dark:bg-sky-400',
      strokeHex: '#0284c7',
      dotColor: 'bg-sky-600 dark:bg-sky-400',
    },
    {
      key: 'rss',
      label: 'RSS Fabrication',
      amount: activeRow.rssFabrication,
      pctOfSales: activeRow.rssPct,
      barColor: 'bg-amber-600 dark:bg-amber-400',
      strokeHex: '#d97706',
      dotColor: 'bg-amber-600 dark:bg-amber-400',
    },
    {
      key: 'dsalary',
      label: 'D.Salary',
      amount: activeRow.dSalary,
      pctOfSales: activeRow.dSalaryPct,
      barColor: 'bg-slate-700 dark:bg-slate-400',
      strokeHex: '#475569',
      dotColor: 'bg-slate-700 dark:bg-slate-400',
    },
  ];

  const maxCategoryAmount = Math.max(1, ...categories.map((c) => c.amount));
  const sumCategories = categories.reduce((acc, c) => acc + c.amount, 0);
  const totalOutflow = sumCategories > 0 ? sumCategories : 1;

  // Build SVG donut segments
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f1e36] dark:text-white">
            Workforce & Cost Split
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Warn limit{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums">
              {settings.categoryWarnPct}%
            </span>{' '}
            of turnover
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="sr-only">Select period</span>
          <select
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0f1e36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f1e36] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="grand-total">Grand Total (YTD)</option>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.month}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Ring Summary + Turnover/Net Snapshot */}
      <div className="mt-4 flex items-center gap-5 border-y border-slate-100 py-4 dark:border-slate-800">
        <div className="relative h-24 w-24 shrink-0">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              className="stroke-slate-100 dark:stroke-slate-800"
              strokeWidth="12"
            />
            {sumCategories > 0 &&
              categories.map((cat) => {
                const segLength = (cat.amount / totalOutflow) * circumference;
                const dashOffset = -runningOffset;
                runningOffset += segLength;
                return (
                  <circle
                    key={cat.key}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={cat.strokeHex}
                    strokeWidth="12"
                    strokeDasharray={`${segLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatPct(activeRow.netSalaryPct, 1)}
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">of sales</span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Turnover</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatCompactINR(activeRow.turnover)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Net Salary</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatCompactINR(activeRow.netSalary)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">T.Salary</span>
            <span className="font-mono font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              {formatCompactINR(activeRow.tSalary)}
            </span>
          </div>
        </div>
      </div>

      {/* Head-by-head proportional bars */}
      <div className="mt-5 space-y-3.5">
        {categories.map((cat) => {
          const widthPct = Math.round((cat.amount / maxCategoryAmount) * 100);
          const payrollShare = sumCategories > 0 ? (cat.amount / totalOutflow) * 100 : 0;
          const isHigh =
            cat.pctOfSales !== null && cat.pctOfSales > settings.categoryWarnPct;

          return (
            <div key={cat.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-xs ${cat.dotColor}`} aria-hidden="true" />
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {cat.label}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">
                    {sumCategories > 0 ? `${payrollShare.toFixed(0)}%` : '—'}
                  </span>
                  <span
                    className={`font-semibold ${
                      isHigh
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {formatPct(cat.pctOfSales, 2)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${cat.barColor}`}
                    style={{ width: `${cat.amount > 0 ? Math.max(2, widthPct) : 0}%` }}
                  />
                </div>
                <span className="w-24 text-right font-mono text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatINR(cat.amount, false)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
