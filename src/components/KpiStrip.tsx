import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { ComputedMonthRow, ThresholdSettings } from '../types/salary';
import { formatCompactINR, formatINR, formatPct } from '../utils/formatters';

interface KpiStripProps {
  rows: ComputedMonthRow[];
  grandTotal: ComputedMonthRow;
  settings: ThresholdSettings;
}

function MiniSparkBars({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(1, ...values);
  return (
    <div
      className="grid h-6 w-full grid-cols-12 items-end gap-1 overflow-hidden"
      aria-hidden="true"
    >
      {values.slice(0, 12).map((v, i) => {
        const heightPct = v > 0 ? Math.max(20, Math.round((v / max) * 100)) : 12;
        return (
          <span
            key={i}
            className={`w-full rounded-t-[2px] transition-all ${
              v > 0 ? color : 'bg-slate-200/80 dark:bg-slate-800'
            }`}
            style={{ height: `${heightPct}%` }}
          />
        );
      })}
    </div>
  );
}

export function KpiStrip({ rows, grandTotal, settings }: KpiStripProps) {
  const activeMonths = rows.filter((r) => r.turnover > 0 || r.netSalary > 0);
  const turnoverMonths = rows.filter((r) => r.turnover > 0);

  const avgMonthlyTurnover =
    turnoverMonths.length > 0 ? grandTotal.turnover / turnoverMonths.length : 0;
  const avgMonthlyNetSalary =
    activeMonths.length > 0 ? grandTotal.netSalary / activeMonths.length : 0;

  const netPct = grandTotal.netSalaryPct;
  const target = settings.netTargetPct;

  const getRatioBadge = () => {
    if (netPct === null) {
      return {
        chip: 'Pending',
        note: 'awaiting turnover',
        chipClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
        Icon: ArrowRight,
      };
    }
    if (netPct <= target * 0.85) {
      return {
        chip: `-${(target - netPct).toFixed(1)}%`,
        note: 'below target cap',
        chipClass: 'bg-[#c4f934] text-[#0f1e36]',
        Icon: ArrowDownRight,
      };
    }
    if (netPct <= target) {
      return {
        chip: `${(target - netPct).toFixed(1)}% left`,
        note: 'near target cap',
        chipClass: 'bg-[#fef08a] text-[#422006]',
        Icon: ArrowRight,
      };
    }
    return {
      chip: `+${(netPct - target).toFixed(1)}%`,
      note: 'over target cap',
      chipClass: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
      Icon: ArrowUpRight,
    };
  };

  const badge = getRatioBadge();
  const BadgeIcon = badge.Icon;

  const tPctOfTotal =
    grandTotal.netSalary > 0
      ? (grandTotal.tSalary / grandTotal.netSalary) * 100
      : 0;
  const dPctOfTotal =
    grandTotal.netSalary > 0
      ? (grandTotal.dSalary / grandTotal.netSalary) * 100
      : 0;

  return (
    <section
      aria-label="Key Financial Metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* Card 1: Total Monthly Turnover */}
      <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Total Turnover
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums truncate">
            {formatINR(grandTotal.turnover, false)}
          </div>
        </div>
        <div className="mt-3 space-y-2.5">
          <MiniSparkBars
            values={rows.map((r) => r.turnover)}
            color="bg-[#0f1e36] dark:bg-[#c4f934]"
          />
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#c4f934] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0f1e36] whitespace-nowrap">
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              {formatCompactINR(avgMonthlyTurnover)}
            </span>
            <span className="truncate">avg / mo ({turnoverMonths.length} active)</span>
          </div>
        </div>
      </div>

      {/* Card 2: Total Net Salary Outflow */}
      <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Net Salary Outflow
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums truncate">
            {formatINR(grandTotal.netSalary, false)}
          </div>
        </div>
        <div className="mt-3 space-y-2.5">
          <MiniSparkBars
            values={rows.map((r) => r.netSalary)}
            color="bg-[#1e3a5f] dark:bg-teal-400"
          />
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#c4f934] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0f1e36] whitespace-nowrap">
              {formatCompactINR(avgMonthlyNetSalary)}
            </span>
            <span className="truncate">avg / mo · T.Sal {formatCompactINR(grandTotal.tSalary)}</span>
          </div>
        </div>
      </div>

      {/* Card 3: Net Salary % of Turnover */}
      <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Net Salary %
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums">
            {formatPct(netPct, 2)}
          </div>
        </div>
        <div className="mt-3 space-y-2.5">
          <MiniSparkBars
            values={rows.map((r) => r.netSalaryPct ?? 0)}
            color="bg-[#2563eb] dark:bg-sky-400"
          />
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap ${badge.chipClass}`}>
              <BadgeIcon className="h-3 w-3" aria-hidden="true" />
              {badge.chip}
            </span>
            <span className="truncate">{badge.note}</span>
          </div>
        </div>
      </div>

      {/* Card 4: Payroll Mix */}
      <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Payroll Mix (T / D)
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums">
            {formatPct(grandTotal.tSalaryPct, 1)}{' '}
            <span className="text-base font-normal text-slate-400">/</span>{' '}
            {formatPct(grandTotal.dSalaryPct, 1)}
          </div>
        </div>
        <div className="mt-3 space-y-2.5">
          <div className="flex h-6 items-center" aria-hidden="true">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              {tPctOfTotal > 0 && (
                <div
                  className="h-full bg-[#0f1e36] dark:bg-[#c4f934]"
                  style={{ width: `${tPctOfTotal}%` }}
                />
              )}
              {dPctOfTotal > 0 && (
                <div
                  className="h-full bg-[#2563eb] dark:bg-sky-400"
                  style={{ width: `${dPctOfTotal}%` }}
                />
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>T.Salary <strong className="font-semibold text-[#0f1e36] dark:text-white">{tPctOfTotal.toFixed(0)}%</strong></span>
            <span>D.Salary <strong className="font-semibold text-[#0f1e36] dark:text-white">{dPctOfTotal.toFixed(0)}%</strong> of net</span>
          </div>
        </div>
      </div>
    </section>
  );
}
