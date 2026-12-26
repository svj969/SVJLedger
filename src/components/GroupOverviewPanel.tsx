import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Factory,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import {
  BranchData,
  CompanyId,
  NavSection,
  ThresholdSettings,
} from '../types/salary';
import {
  calcSafePct,
  computeGrandTotals,
  computeMonthRow,
  createBlankFyRows,
  formatCompactINR,
  formatINR,
  formatPct,
} from '../utils/formatters';

interface GroupOverviewPanelProps {
  fy: string;
  jayam: BranchData;
  svj: BranchData;
  settings: ThresholdSettings;
  onSelectBranch: (branchId: CompanyId) => void;
  onSelectSection: (section: NavSection) => void;
}

interface BranchMetrics {
  turnover: number;
  netSalary: number;
  salaryPct: number | null;
  ebTotal: number;
  ebPct: number | null;
  canteenTotal: number;
  canteenPct: number | null;
  monthlyRent: number;
  advanceTotal: number;
  roomsCount: number;
  ebMeters: number;
  canteenVouchers: number;
  activeMonths: number;
}

function summarizeBranch(branch: BranchData, fy: string, settings: ThresholdSettings): BranchMetrics {
  const rawRows = branch.years[fy] ?? createBlankFyRows(fy, `${branch.id}-`);
  const computed = rawRows.map((r) => computeMonthRow(r, settings.tSalaryMode));
  const totals = computeGrandTotals(computed);

  const fyBills = branch.ebBills[fy] ?? {};
  let ebTotal = 0;
  for (const row of computed) {
    const mBills = fyBills[row.month] ?? {};
    for (const c of branch.ebConsumers) {
      ebTotal += mBills[c.id] ?? 0;
    }
  }

  const canteenList = branch.canteenEntries[fy] ?? [];
  const canteenTotal = canteenList.reduce((s, e) => s + e.creditAmount, 0);

  const monthlyRent = branch.accommodations.reduce((s, a) => s + a.rent, 0);
  const advanceTotal = branch.accommodations.reduce((s, a) => s + a.advance, 0);
  const roomsCount = branch.accommodations.reduce((s, a) => s + a.roomsCount, 0);

  return {
    turnover: totals.turnover,
    netSalary: totals.netSalary,
    salaryPct: totals.netSalaryPct,
    ebTotal,
    ebPct: calcSafePct(ebTotal, totals.turnover),
    canteenTotal,
    canteenPct: calcSafePct(canteenTotal, totals.turnover),
    monthlyRent,
    advanceTotal,
    roomsCount,
    ebMeters: branch.ebConsumers.length,
    canteenVouchers: canteenList.length,
    activeMonths: computed.filter((r) => r.turnover > 0).length,
  };
}

/**
 * MHCONNEKT-inspired Semi-Circular Tick Arc Gauge showing Opex Ratio vs Turnover
 */
function SemiTickGauge({ pct, label, sub }: { pct: number | null; label: string; sub: string }) {
  const totalTicks = 32;
  const clampedPct = Math.min(100, Math.max(0, pct ?? 0));
  const filledTicks = Math.round((clampedPct / 100) * totalTicks);
  const cx = 100;
  const cy = 92;
  const rInner = 64;
  const rOuter = 78;

  return (
    <div className="flex flex-col items-center justify-center">
      <svg viewBox="0 0 200 110" className="h-auto w-full max-w-[230px]" aria-hidden="true">
        {Array.from({ length: totalTicks }).map((_, i) => {
          const angleDeg = 180 - (i / (totalTicks - 1)) * 180;
          const rad = (angleDeg * Math.PI) / 180;
          const x1 = cx + rInner * Math.cos(rad);
          const y1 = cy - rInner * Math.sin(rad);
          const x2 = cx + rOuter * Math.cos(rad);
          const y2 = cy - rOuter * Math.sin(rad);
          const isFilled = i < filledTicks;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth="3.5"
              strokeLinecap="round"
              className={
                isFilled
                  ? 'stroke-[#2563eb] dark:stroke-[#c4f934]'
                  : 'stroke-slate-200 dark:stroke-slate-700'
              }
            />
          );
        })}
        <text
          x={cx}
          y={cy - 18}
          textAnchor="middle"
          className="fill-[#0f1e36] dark:fill-white font-mono text-[26px] font-bold tabular-nums"
        >
          {label}
        </text>
        <text
          x={cx}
          y={cy + 2}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
        >
          {sub}
        </text>
      </svg>
    </div>
  );
}

export function GroupOverviewPanel({
  fy,
  jayam,
  svj,
  settings,
  onSelectBranch,
  onSelectSection,
}: GroupOverviewPanelProps) {
  const b1 = summarizeBranch(jayam, fy, settings);
  const b2 = summarizeBranch(svj, fy, settings);

  const groupTurnover = b1.turnover + b2.turnover;
  const groupSalary = b1.netSalary + b2.netSalary;
  const groupEb = b1.ebTotal + b2.ebTotal;
  const groupCanteen = b1.canteenTotal + b2.canteenTotal;
  const groupRent = b1.monthlyRent + b2.monthlyRent;
  const groupAdvance = b1.advanceTotal + b2.advanceTotal;

  const groupSalaryPct = calcSafePct(groupSalary, groupTurnover);
  const groupEbPct = calcSafePct(groupEb, groupTurnover);
  const groupCanteenPct = calcSafePct(groupCanteen, groupTurnover);
  const groupOpexPct = calcSafePct(groupSalary + groupEb + groupCanteen, groupTurnover);

  const costItems = [
    { label: 'Net Salary', jayam: b1.netSalary, svj: b2.netSalary },
    { label: 'EB Charges', jayam: b1.ebTotal, svj: b2.ebTotal },
    { label: 'Canteen', jayam: b1.canteenTotal, svj: b2.canteenTotal },
    { label: 'Rent (Yr)', jayam: b1.monthlyRent * 12, svj: b2.monthlyRent * 12 },
  ];
  const maxBar = Math.max(1, ...costItems.flatMap((c) => [c.jayam, c.svj]));

  const chartW = 540;
  const chartH = 230;
  const padL = 58;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const slotW = plotW / costItems.length;

  const alerts: Array<{ title: string; sub: string; action: () => void }> = [];
  if (groupSalaryPct !== null && groupSalaryPct > settings.netTargetPct) {
    alerts.push({
      title: `Salary ${groupSalaryPct.toFixed(1)}% above ${settings.netTargetPct}% cap`,
      sub: 'Workforce Payroll',
      action: () => onSelectSection('departments'),
    });
  }
  if (groupEbPct !== null && groupEbPct > settings.ebTargetPct) {
    alerts.push({
      title: `EB Charges ${groupEbPct.toFixed(1)}% above ${settings.ebTargetPct}% cap`,
      sub: 'EB Consumption',
      action: () => onSelectSection('eb'),
    });
  }
  if (b1.turnover === 0 && b1.ebMeters === 0) {
    alerts.push({
      title: 'Jayam Engineering (B1) awaiting uploads',
      sub: 'Branch 1 Setup',
      action: () => onSelectBranch('jayam'),
    });
  }

  return (
    <div className="space-y-5">
      {/* 5-Card MHCONNEKT KPI Row with Electric Lime Chips */}
      <section
        aria-label="Group Consolidated KPIs"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5"
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Group Turnover
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0f1e36] dark:text-white tabular-nums">
            {formatCompactINR(groupTurnover)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#c4f934] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0f1e36]">
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              2 Co.
            </span>
            <span className="truncate">Jayam + SVJ</span>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Net Salary
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0f1e36] dark:text-white tabular-nums">
            {formatCompactINR(groupSalary)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                groupSalaryPct !== null && groupSalaryPct > settings.netTargetPct
                  ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-[#c4f934] text-[#0f1e36]'
              }`}
            >
              {formatPct(groupSalaryPct, 1)}
            </span>
            <span className="truncate">cap {settings.netTargetPct}%</span>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            EB Charges
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0f1e36] dark:text-white tabular-nums">
            {formatCompactINR(groupEb)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                groupEbPct !== null && groupEbPct > settings.ebTargetPct
                  ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-[#c4f934] text-[#0f1e36]'
              }`}
            >
              <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
              {formatPct(groupEbPct, 1)}
            </span>
            <span className="truncate">{b1.ebMeters + b2.ebMeters} meters</span>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Canteen Credits
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0f1e36] dark:text-white tabular-nums">
            {formatCompactINR(groupCanteen)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#c4f934] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0f1e36]">
              {formatPct(groupCanteenPct, 1)}
            </span>
            <span className="truncate">{b1.canteenVouchers + b2.canteenVouchers} vouchers</span>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[13px] font-semibold text-[#0f1e36] dark:text-slate-200">
            Accommodation
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0f1e36] dark:text-white tabular-nums">
            {formatCompactINR(groupRent)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center rounded-full bg-[#c4f934] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0f1e36]">
              {b1.roomsCount + b2.roomsCount} rms
            </span>
            <span className="truncate">Adv {formatCompactINR(groupAdvance)}</span>
          </div>
        </div>
      </section>

      {/* Main Split Grid: Deep Navy Organization Chart (8 cols) + Alerts & Tick Gauge (4 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#0f1e36] dark:text-white">
                Organization-Wise Cost Heads
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Jayam Engineering (Branch 1) vs SVJ Lasertech (Branch 2) — {fy}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#c4f934] ring-1 ring-[#84cc16]" aria-hidden="true" />
                Jayam (B1)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0f1e36] dark:bg-blue-400" aria-hidden="true" />
                SVJ (B2)
              </span>
            </div>
          </div>

          <div className="mt-5">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="h-auto w-full select-none"
              role="img"
              aria-label="Jayam vs SVJ Cost Head Comparison Chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const val = maxBar * t;
                const y = padT + plotH - t * plotH;
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      className="stroke-slate-100 dark:stroke-slate-800"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[9.5px] tabular-nums"
                    >
                      {formatCompactINR(val)}
                    </text>
                  </g>
                );
              })}

              {costItems.map((item, idx) => {
                const cx = padL + idx * slotW + slotW / 2;
                const barW = 30;
                const baseY = padT + plotH;
                const h1 = (item.jayam / maxBar) * plotH;
                const h2 = (item.svj / maxBar) * plotH;

                return (
                  <g key={item.label}>
                    <rect
                      x={cx - barW - 4}
                      y={baseY - h1}
                      width={barW}
                      height={Math.max(item.jayam > 0 ? 3 : 2, h1)}
                      rx="6"
                      fill="#c4f934"
                    />
                    <rect
                      x={cx + 4}
                      y={baseY - h2}
                      width={barW}
                      height={Math.max(item.svj > 0 ? 3 : 2, h2)}
                      rx="6"
                      className="fill-[#0f1e36] dark:fill-blue-400"
                    />
                    {item.svj > 0 && (
                      <text
                        x={cx + 4 + barW / 2}
                        y={baseY - h2 - 6}
                        textAnchor="middle"
                        className="fill-[#0f1e36] dark:fill-slate-200 font-mono text-[9px] font-bold tabular-nums"
                      >
                        {formatCompactINR(item.svj)}
                      </text>
                    )}
                    <text
                      x={cx}
                      y={chartH - 12}
                      textAnchor="middle"
                      className="fill-slate-600 dark:fill-slate-400 text-[11px] font-medium"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right Stack: Alerts Card + MHCONNEKT Semi-Circular Tick Gauge */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0f1e36] dark:text-white">
              <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <span>Operational Alerts</span>
            </div>
            <div className="mt-3.5 space-y-2.5">
              {alerts.length === 0 ? (
                <div className="rounded-xl bg-[#f3f6fb] px-3.5 py-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  All tracked cost heads are within target thresholds.
                </div>
              ) : (
                alerts.map((al, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={al.action}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-[#0f1e36]/20 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[#0f1e36] dark:text-white">
                        {al.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {al.sub}
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="flex-1 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
            <SemiTickGauge
              pct={groupOpexPct}
              label={formatPct(groupOpexPct, 1)}
              sub="Combined Opex % of Sales"
            />
          </div>
        </div>
      </div>

      {/* Dual Branch Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {[
          {
            id: 'jayam' as CompanyId,
            name: 'Jayam Engineering',
            branch: 'Branch 1',
            metrics: b1,
            accomCount: jayam.accommodations.length,
            badgeClass: 'bg-[#c4f934] text-[#0f1e36]',
          },
          {
            id: 'svj' as CompanyId,
            name: 'SVJ Lasertech',
            branch: 'Branch 2',
            metrics: b2,
            accomCount: svj.accommodations.length,
            badgeClass: 'bg-[#0f1e36] text-[#c4f934]',
          },
        ].map(({ id, name, branch, metrics, accomCount, badgeClass }) => (
          <div
            key={id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-3.5">
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${badgeClass}`}>
                <Factory className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {branch}
                </div>
                <h3 className="text-base font-bold text-[#0f1e36] dark:text-white">
                  {name}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>Sales {formatCompactINR(metrics.turnover)}</span>
                  <span>·</span>
                  <span>EB {metrics.ebMeters} meters</span>
                  <span>·</span>
                  <span>{accomCount} stays</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectBranch(id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1a2f52] dark:bg-[#c4f934] dark:text-[#0f1e36] whitespace-nowrap"
            >
              <span>Open Branch</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      {/* Consolidated Group Register Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,30,54,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-[#0f1e36] dark:text-white">
            Consolidated Group Summary — {fy}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#f3f6fb] text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <th scope="col" className="px-5 py-3 whitespace-nowrap">Operational Head</th>
                <th scope="col" className="px-4 py-3 text-right whitespace-nowrap">Jayam (Branch 1)</th>
                <th scope="col" className="px-4 py-3 text-right whitespace-nowrap">SVJ (Branch 2)</th>
                <th scope="col" className="px-4 py-3 text-right whitespace-nowrap">Group Total</th>
                <th scope="col" className="px-4 py-3 text-right whitespace-nowrap">% of Sales</th>
                <th scope="col" className="no-print px-4 py-3 text-center whitespace-nowrap">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3.5 font-semibold text-[#0f1e36] dark:text-white">Turnover (Sales)</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b1.turnover, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b2.turnover, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-bold text-[#0f1e36] dark:text-white tabular-nums">{formatINR(groupTurnover, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono text-slate-500 tabular-nums">100.00%</td>
                <td className="no-print px-4 py-3 text-center">
                  <button type="button" onClick={() => onSelectSection('ledger')} className="font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]">View</button>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3.5 font-semibold text-[#0f1e36] dark:text-white">Net Salary Expense</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b1.netSalary, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b2.netSalary, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-bold text-[#0f1e36] dark:text-white tabular-nums">{formatINR(groupSalary, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">{formatPct(groupSalaryPct, 2)}</td>
                <td className="no-print px-4 py-3 text-center">
                  <button type="button" onClick={() => onSelectSection('departments')} className="font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]">View</button>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3.5 font-semibold text-[#0f1e36] dark:text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    EB Consumption Charges
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b1.ebTotal, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b2.ebTotal, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-bold text-[#0f1e36] dark:text-white tabular-nums">{formatINR(groupEb, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">{formatPct(groupEbPct, 2)}</td>
                <td className="no-print px-4 py-3 text-center">
                  <button type="button" onClick={() => onSelectSection('eb')} className="font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]">View</button>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3.5 font-semibold text-[#0f1e36] dark:text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <UtensilsCrossed className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                    Canteen Credit Expenses
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b1.canteenTotal, true)}</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b2.canteenTotal, true)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-bold text-[#0f1e36] dark:text-white tabular-nums">{formatINR(groupCanteen, true)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">{formatPct(groupCanteenPct, 2)}</td>
                <td className="no-print px-4 py-3 text-center">
                  <button type="button" onClick={() => onSelectSection('canteen')} className="font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]">View</button>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3.5 font-semibold text-[#0f1e36] dark:text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    Accommodation Rent (Monthly)
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b1.monthlyRent, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatINR(b2.monthlyRent, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono font-bold text-[#0f1e36] dark:text-white tabular-nums">{formatINR(groupRent, false)}</td>
                <td className="px-4 py-3.5 text-right font-mono text-slate-500 tabular-nums">Adv {formatCompactINR(groupAdvance)}</td>
                <td className="no-print px-4 py-3 text-center">
                  <button type="button" onClick={() => onSelectSection('accommodation')} className="font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]">View</button>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="bg-[#0f1e36] text-white">
                <th scope="row" className="px-5 py-3.5 font-semibold">Combined Opex (Excl. Rent)</th>
                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">
                  {formatINR(b1.netSalary + b1.ebTotal + b1.canteenTotal, false)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">
                  {formatINR(b2.netSalary + b2.ebTotal + b2.canteenTotal, false)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums">
                  {formatINR(groupSalary + groupEb + groupCanteen, false)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-bold text-[#c4f934] tabular-nums">
                  {formatPct(groupOpexPct, 2)}
                </td>
                <td className="no-print px-4 py-3.5" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
