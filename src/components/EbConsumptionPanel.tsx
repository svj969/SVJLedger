import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ComputedMonthRow, EbConsumer, ThresholdSettings } from '../types/salary';
import {
  downloadEbExcelTemplate,
  parseEbSpreadsheet,
  readSpreadsheetRows,
} from '../utils/excel';
import { extractPdfTableData, parseEbPdfLines } from '../utils/pdf';
import {
  calcSafePct,
  exportEbMonthlyToCsv,
  formatCompactINR,
  formatINR,
  formatPct,
} from '../utils/formatters';

interface EbConsumptionPanelProps {
  orgLabel: string;
  fy: string;
  rows: ComputedMonthRow[];
  consumers: EbConsumer[];
  billsForFy: Record<string, Record<string, number>>;
  settings: ThresholdSettings;
  onUpdateBill: (monthLabel: string, consumerId: string, amount: number) => void;
  onAddConsumer: (consumer: Omit<EbConsumer, 'id'>) => void;
  onDeleteConsumer: (consumerId: string) => void;
  onBulkImportEb: (
    updatedBills: Record<string, Record<string, number>>,
    newConsumers: EbConsumer[]
  ) => void;
  onNotify: (msg: string) => void;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function EbConsumptionPanel({
  orgLabel,
  fy,
  rows,
  consumers,
  billsForFy,
  settings,
  onAddConsumer,
  onDeleteConsumer,
  onBulkImportEb,
  onNotify,
}: EbConsumptionPanelProps) {
  const [subTab, setSubTab] = useState<'directory' | 'monthly'>('directory');
  const [selectedMonth, setSelectedMonth] = useState<string>(rows[0]?.month ?? 'Apr-26');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');
  const [showAllUnits, setShowAllUnits] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newConsumer, setNewConsumer] = useState<Omit<EbConsumer, 'id'>>({
    serviceNumber: '',
    location: '',
    plotNo: '',
    address: '',
  });
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const registerRef = useRef<HTMLDivElement | null>(null);

  const safeSelectedMonth = useMemo(() => {
    if (rows.some((r) => r.month === selectedMonth)) return selectedMonth;
    return rows[0]?.month ?? selectedMonth;
  }, [rows, selectedMonth]);

  const filteredConsumers = useMemo(() => {
    if (selectedGroupFilter === 'all') return consumers;
    return consumers.filter((c) => {
      const lower = c.location.toLowerCase();
      if (selectedGroupFilter === 'main') {
        return lower.includes('laser') || lower.includes('weld unit');
      }
      if (selectedGroupFilter === 'warehouse') return lower.includes('warehouse');
      if (selectedGroupFilter === 'paintshop') return lower.includes('paintshop');
      if (selectedGroupFilter === 'other') {
        return (
          !lower.includes('laser') &&
          !lower.includes('weld unit') &&
          !lower.includes('warehouse') &&
          !lower.includes('paintshop')
        );
      }
      return true;
    });
  }, [consumers, selectedGroupFilter]);

  const monthlyEbSummary = useMemo(() => {
    return rows.map((row) => {
      const monthBills = billsForFy[row.month] ?? {};
      const totalEb = filteredConsumers.reduce(
        (sum, c) => sum + (monthBills[c.id] ?? 0),
        0
      );
      const ebPct = calcSafePct(totalEb, row.turnover);
      return {
        month: row.month,
        shortLabel: row.month.split('-')[0],
        turnover: row.turnover,
        totalEb,
        ebPct,
        bills: monthBills,
      };
    });
  }, [rows, filteredConsumers, billsForFy]);

  const grandTurnover = monthlyEbSummary.reduce((s, m) => s + m.turnover, 0);
  const grandEb = monthlyEbSummary.reduce((s, m) => s + m.totalEb, 0);
  const grandEbPct = calcSafePct(grandEb, grandTurnover);
  const activeMonths = monthlyEbSummary.filter((m) => m.totalEb > 0);
  const avgMonthlyEb = activeMonths.length > 0 ? grandEb / activeMonths.length : 0;

  const consumerTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of consumers) {
      map[c.id] = rows.reduce(
        (s, r) => s + ((billsForFy[r.month] ?? {})[c.id] ?? 0),
        0
      );
    }
    return map;
  }, [consumers, rows, billsForFy]);

  const sortedFilteredConsumers = useMemo(() => {
    return [...filteredConsumers].sort(
      (a, b) => (consumerTotals[b.id] ?? 0) - (consumerTotals[a.id] ?? 0)
    );
  }, [filteredConsumers, consumerTotals]);

  const topConsumer = sortedFilteredConsumers[0] ?? null;

  const peakMonth = useMemo(() => {
    if (activeMonths.length === 0) return null;
    return activeMonths.reduce((best, curr) =>
      curr.totalEb > best.totalEb ? curr : best
    );
  }, [activeMonths]);

  const lowestPctMonth = useMemo(() => {
    const withPct = activeMonths.filter((m) => m.ebPct !== null);
    if (withPct.length === 0) return null;
    return withPct.reduce((best, curr) =>
      (curr.ebPct ?? 999) < (best.ebPct ?? 999) ? curr : best
    );
  }, [activeMonths]);

  const groupCountsAndTotals = useMemo(() => {
    const bucket = {
      all: { key: 'all', label: 'All Connections', count: consumers.length, amount: 0 },
      main: { key: 'main', label: 'Main Plant (Laser & Weld)', count: 0, amount: 0 },
      warehouse: { key: 'warehouse', label: 'Warehouse Units', count: 0, amount: 0 },
      paintshop: { key: 'paintshop', label: 'Paintshop Units', count: 0, amount: 0 },
      other: { key: 'other', label: 'Other Connections', count: 0, amount: 0 },
    };

    for (const c of consumers) {
      const val = consumerTotals[c.id] ?? 0;
      bucket.all.amount += val;
      const lower = c.location.toLowerCase();
      if (lower.includes('warehouse')) {
        bucket.warehouse.count += 1;
        bucket.warehouse.amount += val;
      } else if (lower.includes('paintshop')) {
        bucket.paintshop.count += 1;
        bucket.paintshop.amount += val;
      } else if (lower.includes('laser') || lower.includes('weld unit')) {
        bucket.main.count += 1;
        bucket.main.amount += val;
      } else {
        bucket.other.count += 1;
        bucket.other.amount += val;
      }
    }

    return [
      bucket.all,
      bucket.main,
      bucket.warehouse,
      bucket.paintshop,
      ...(bucket.other.count > 0 ? [bucket.other] : []),
    ];
  }, [consumers, consumerTotals]);

  const allEbTotal = Math.max(1, groupCountsAndTotals[0]?.amount ?? 0);

  const selectedMonthIdx = Math.max(
    0,
    monthlyEbSummary.findIndex((m) => m.month === safeSelectedMonth)
  );
  const selectedMonthSummary = monthlyEbSummary[selectedMonthIdx] ?? monthlyEbSummary[0];
  const activeMonthBills = billsForFy[safeSelectedMonth] ?? {};
  const activeMonthTurnover = selectedMonthSummary?.turnover ?? 0;
  const activeMonthTotalEb = selectedMonthSummary?.totalEb ?? 0;
  const activeMonthEbPct = selectedMonthSummary?.ebPct ?? null;

  const isOverCap = grandEbPct !== null && grandEbPct > settings.ebTargetPct;
  const capDiff = grandEbPct !== null ? grandEbPct - settings.ebTargetPct : null;
  const capRatio = Math.min(
    1,
    Math.max(0, grandEbPct !== null && settings.ebTargetPct > 0 ? grandEbPct / (settings.ebTargetPct * 1.4) : 0)
  );

  // Barcode / tick histogram heights for Total EB card
  const maxMonthEb = Math.max(1, ...monthlyEbSummary.map((m) => m.totalEb));

  // Smooth wave curve for Turnover Synced card
  const waveW = 240;
  const waveH = 56;
  const maxTurnover = Math.max(1, ...monthlyEbSummary.map((m) => m.turnover));
  const turnoverPoints = monthlyEbSummary.map((m, i) => ({
    x: (i / Math.max(1, monthlyEbSummary.length - 1)) * (waveW - 12) + 6,
    y: waveH - 8 - (m.turnover / maxTurnover) * (waveH - 18),
  }));
  const turnoverWavePath = buildSmoothPath(turnoverPoints);

  // Smooth mini sparkline for Avg Monthly EB card (monthly EB %)
  const sparkW = 160;
  const sparkH = 44;
  const validPctMax = Math.max(
    settings.ebTargetPct + 2,
    ...monthlyEbSummary.map((m) => m.ebPct ?? 0)
  );
  const pctPoints = monthlyEbSummary
    .map((m, i) =>
      m.ebPct !== null
        ? {
            x: (i / Math.max(1, monthlyEbSummary.length - 1)) * (sparkW - 10) + 5,
            y: sparkH - 6 - (m.ebPct / validPctMax) * (sparkH - 14),
          }
        : null
    )
    .filter((p): p is { x: number; y: number } => p !== null);
  const pctSparkPath = buildSmoothPath(pctPoints);

  // Semi-circular radial gauge ticks (Aura bottom right "Practice rhythm")
  const totalTicks = 30;
  const gaugeMaxPct = Math.max(settings.ebTargetPct * 1.5, (grandEbPct ?? 0) + 2, 10);
  const gaugeFilledPct = grandEbPct !== null ? Math.min(1, Math.max(0, grandEbPct / gaugeMaxPct)) : 0;
  const activeTickCount = Math.round(gaugeFilledPct * totalTicks);
  const needleAngleDeg = -180 + gaugeFilledPct * 180;
  const needleRad = (needleAngleDeg * Math.PI) / 180;
  const gx = 100;
  const gy = 98;
  const needleLen = 64;
  const nx = gx + needleLen * Math.cos(needleRad);
  const ny = gy + needleLen * Math.sin(needleRad);

  const monthDeltaFromAvg =
    avgMonthlyEb > 0 && activeMonthTotalEb > 0
      ? ((activeMonthTotalEb - avgMonthlyEb) / avgMonthlyEb) * 100
      : null;

  const withinCapMonthsCount = activeMonths.filter(
    (m) => m.ebPct !== null && m.ebPct <= settings.ebTargetPct
  ).length;

  const visibleDeckUnits = showAllUnits
    ? sortedFilteredConsumers
    : sortedFilteredConsumers.slice(0, 3);

  const handleCycleMonth = (dir: -1 | 1) => {
    if (monthlyEbSummary.length === 0) return;
    const nextIdx = (selectedMonthIdx + dir + monthlyEbSummary.length) % monthlyEbSummary.length;
    setSelectedMonth(monthlyEbSummary[nextIdx].month);
  };

  const handleExportCsv = () => {
    const csv = exportEbMonthlyToCsv(orgLabel, fy, rows, filteredConsumers, billsForFy);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orgLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_EB_vs_Turnover_${fy.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${fy} EB Consumption Report CSV.`);
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf')) {
        const { rows: pdfRows, lines } = await extractPdfTableData(file);
        let result = parseEbPdfLines(lines, pdfRows, fy, consumers, safeSelectedMonth);
        if (result.importedCount === 0 && result.newConsumers.length === 0) {
          result = parseEbSpreadsheet(pdfRows, fy, consumers, safeSelectedMonth);
        }
        if (result.importedCount === 0 && result.newConsumers.length === 0) {
          onNotify(
            `No EB service bills found in ${file.name}. Ensure the PDF contains selectable text with Service Numbers and amounts.`
          );
          return;
        }
        onBulkImportEb(result.updatedBills, result.newConsumers);
        onNotify(
          `Imported ${result.importedCount} EB bill value(s)${
            result.newConsumers.length > 0 ? ` and added ${result.newConsumers.length} new service(s)` : ''
          } from PDF ${file.name}.`
        );
        return;
      }

      const sheetRows = await readSpreadsheetRows(file);
      const { updatedBills, newConsumers, importedCount } = parseEbSpreadsheet(
        sheetRows,
        fy,
        consumers,
        safeSelectedMonth
      );
      if (importedCount === 0 && newConsumers.length === 0) {
        onNotify('No EB bill entries found. Check Service Number or Month columns.');
        return;
      }
      onBulkImportEb(updatedBills, newConsumers);
      onNotify(
        `Imported ${importedCount} EB bill values${
          newConsumers.length > 0 ? ` and added ${newConsumers.length} new service(s)` : ''
        } from ${file.name}.`
      );
    } catch {
      onNotify('Failed to read file. Upload a valid .xlsx, .xls, .csv, or text-based .pdf file.');
    }
  };

  const handleCreateConsumer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConsumer.serviceNumber.trim() || !newConsumer.location.trim()) return;
    onAddConsumer({
      serviceNumber: newConsumer.serviceNumber.trim(),
      location: newConsumer.location.trim(),
      plotNo: newConsumer.plotNo.trim() || '—',
      address: newConsumer.address.trim() || '—',
    });
    onNotify(`Added EB service ${newConsumer.serviceNumber}.`);
    setNewConsumer({ serviceNumber: '', location: '', plotNo: '', address: '' });
    setAddModalOpen(false);
  };

  const scrollToRegister = (tab: 'directory' | 'monthly') => {
    setSubTab(tab);
    registerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      {/* Hidden Excel / PDF upload input */}
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.pdf,application/pdf"
        onChange={handleExcelUpload}
        className="hidden"
      />

      {/* Empty State when no EB meters exist yet (e.g., Jayam Branch 1) */}
      {consumers.length === 0 ? (
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-[#f8faf7] shadow-sm dark:border-slate-800 dark:bg-[#10140f]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 px-6 py-5 dark:border-white/10">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#111810] text-[#c4f934]">
                <Zap className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#111810] dark:text-white">
                  EB Consumption — {orgLabel}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {fy} · Read-only meter charges updated via Excel or PDF upload
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadEbExcelTemplate(fy, consumers)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Template (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#c4f934] px-3.5 py-2 text-xs font-semibold text-[#13200b] hover:brightness-95 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Excel / PDF</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e4f9b0] text-[#13200b]">
              <Zap className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[#111810] dark:text-white">
              No EB service connections added for {orgLabel}
            </h3>
            <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Add meter service numbers manually or bulk upload an Excel (.xlsx/.csv) or PDF statement with Service No, Unit Name, Plot No, Address, Month, and Bill Amount.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#111810] hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Excel / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111810] px-4 py-2 text-xs font-semibold text-[#c4f934] hover:bg-[#1f291c]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add First Service</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* ─── AURA SPLIT LIGHT TOP BENTO + DEEP OBSIDIAN BOTTOM DECK ─── */}
          <section
            aria-label="EB Consumption Aura Dashboard"
            className="overflow-hidden rounded-3xl border border-slate-200/80 shadow-sm dark:border-slate-800"
          >
            {/* TOP LIGHT BENTO SHEET */}
            <div className="bg-[#f8faf7] p-5 text-[#111810] sm:p-7">
              {/* Top Header Row */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#111810] text-[#c4f934] shadow-xs">
                    <Zap className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
                      <span>{orgLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{fy}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        <span>Read-only bills</span>
                      </span>
                    </div>
                    <h2 className="mt-0.5 text-xl font-bold tracking-tight text-[#111810] sm:text-2xl">
                      EB Consumption Overview
                    </h2>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="no-print flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadEbExcelTemplate(fy, consumers)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Template (.xlsx)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#c4f934] px-3.5 py-2 text-xs font-semibold text-[#13200b] hover:brightness-95 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload Excel / PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Print Report</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#111810] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1f291c] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Service</span>
                  </button>
                </div>
              </div>

              {/* Horizontal Month Selector Strip (Aura Date Ribbon) */}
              <div className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCycleMonth(-1)}
                    aria-label="Previous month"
                    className="no-print flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#f8faf7] text-slate-600 hover:bg-slate-100"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="flex flex-1 items-center justify-between gap-1 overflow-x-auto py-0.5">
                    {monthlyEbSummary.map((m) => {
                      const isActive = m.month === safeSelectedMonth;
                      const over = m.ebPct !== null && m.ebPct > settings.ebTargetPct;
                      return (
                        <button
                          key={m.month}
                          type="button"
                          onClick={() => setSelectedMonth(m.month)}
                          className={`flex min-w-[52px] flex-1 flex-col items-center rounded-xl px-2 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-[#111810] text-white shadow-xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <span className="text-xs font-bold leading-none">{m.shortLabel}</span>
                          <span
                            className={`mt-1 font-mono text-[10px] leading-none tabular-nums ${
                              isActive ? 'text-[#c4f934]' : 'text-slate-400'
                            }`}
                          >
                            {m.totalEb > 0 ? formatCompactINR(m.totalEb).replace('₹', '') : '—'}
                          </span>
                          <span
                            className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                              m.totalEb === 0
                                ? isActive
                                  ? 'bg-white/30'
                                  : 'bg-slate-200'
                                : over
                                ? 'bg-red-500'
                                : isActive
                                ? 'bg-[#c4f934]'
                                : 'bg-lime-500'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCycleMonth(1)}
                    aria-label="Next month"
                    className="no-print flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#f8faf7] text-slate-600 hover:bg-slate-100"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Centered Aura Active Month Bracket Readout */}
                <div className="mt-2.5 flex items-center justify-center gap-3 border-t border-slate-100 pt-2.5 text-xs">
                  <span className="hidden h-px flex-1 bg-gradient-to-r from-transparent to-slate-200 sm:block" />
                  <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[#f8faf7] px-3.5 py-1.5 font-mono text-[11px] text-[#111810] tabular-nums">
                    <span className="font-sans font-semibold">{safeSelectedMonth}</span>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <span>EB {formatINR(activeMonthTotalEb, false)}</span>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <span className="text-slate-500">Sales {formatCompactINR(activeMonthTurnover)}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-semibold ${
                        activeMonthEbPct !== null && activeMonthEbPct > settings.ebTargetPct
                          ? 'bg-red-100 text-red-700'
                          : 'bg-[#c4f934] text-[#13200b]'
                      }`}
                    >
                      {formatPct(activeMonthEbPct, 2)}
                    </span>
                  </div>
                  <span className="hidden h-px flex-1 bg-gradient-to-l from-transparent to-slate-200 sm:block" />
                </div>
              </div>

              {/* Main Aura Bento Grid */}
              <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* Left 2×2 Light Metric Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-8">
                  {/* Card 1: Total EB Charges + Barcode Tick Histogram */}
                  <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Total EB Charges ({fy})
                      </span>
                      <span className="rounded-lg bg-[#e4f9b0] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#13200b] tabular-nums">
                        {activeMonths.length}/12 mo
                      </span>
                    </div>

                    <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#111810] tabular-nums">
                      {formatINR(grandEb, false)}
                    </div>

                    {/* Barcode / Tick Histogram */}
                    <div className="mt-4 flex h-14 items-end gap-[3px]">
                      {monthlyEbSummary.map((m) => {
                        const pct = m.totalEb > 0 ? Math.max(12, Math.round((m.totalEb / maxMonthEb) * 100)) : 8;
                        const isSelected = m.month === safeSelectedMonth;
                        const isPeak = peakMonth?.month === m.month && m.totalEb > 0;
                        return (
                          <button
                            key={m.month}
                            type="button"
                            onClick={() => setSelectedMonth(m.month)}
                            title={`${m.month}: ${formatINR(m.totalEb, false)}`}
                            className="flex h-full flex-1 items-end focus:outline-none"
                          >
                            <span
                              className={`block w-full rounded-t-sm transition-colors ${
                                isSelected
                                  ? 'bg-[#84cc16]'
                                  : isPeak
                                  ? 'bg-[#111810]'
                                  : m.totalEb > 0
                                  ? 'bg-slate-400 hover:bg-[#111810]'
                                  : 'bg-slate-200'
                              }`}
                              style={{ height: `${pct}%` }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Card 2: Turnover Synced + Smooth Bezier Wave */}
                  <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Turnover Synced ({fy})
                      </span>
                      <span className="rounded-lg bg-[#111810] px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                        {formatCompactINR(grandTurnover)}
                      </span>
                    </div>

                    <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#111810] tabular-nums">
                      {formatCompactINR(grandTurnover)}
                    </div>

                    <div className="mt-3">
                      <svg
                        viewBox={`0 0 ${waveW} ${waveH}`}
                        className="h-12 w-full"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <path
                          d={turnoverWavePath}
                          fill="none"
                          stroke="#111810"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                        {turnoverPoints[selectedMonthIdx] && (
                          <circle
                            cx={turnoverPoints[selectedMonthIdx].x}
                            cy={turnoverPoints[selectedMonthIdx].y}
                            r="4"
                            fill="#84cc16"
                            stroke="#111810"
                            strokeWidth="2"
                          />
                        )}
                      </svg>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>{monthlyEbSummary[0]?.shortLabel}</span>
                        <span className="font-sans text-slate-500">
                          Best: {lowestPctMonth ? `${lowestPctMonth.shortLabel} (${formatPct(lowestPctMonth.ebPct, 1)})` : '—'}
                        </span>
                        <span>{monthlyEbSummary[monthlyEbSummary.length - 1]?.shortLabel}</span>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Avg Monthly EB + Mini Trend */}
                  <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Average Monthly EB
                      </span>
                      {monthDeltaFromAvg !== null && (
                        <span
                          className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                            monthDeltaFromAvg > 0
                              ? 'bg-red-50 text-red-700'
                              : 'bg-[#e4f9b0] text-[#13200b]'
                          }`}
                        >
                          {monthDeltaFromAvg > 0 ? '+' : ''}
                          {monthDeltaFromAvg.toFixed(0)}% vs avg
                        </span>
                      )}
                    </div>

                    <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#111810] tabular-nums">
                      {formatINR(avgMonthlyEb, false)}
                      <span className="ml-1 font-sans text-xs font-medium text-slate-400">/mo</span>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-3">
                      <div className="text-[11px] text-slate-500 leading-snug">
                        Peak month:{' '}
                        <strong className="font-mono text-[#111810] tabular-nums">
                          {peakMonth ? `${peakMonth.month} (${formatCompactINR(peakMonth.totalEb)})` : '—'}
                        </strong>
                      </div>
                      <svg viewBox={`0 0 ${sparkW} ${sparkH}`} className="h-10 w-28 shrink-0" aria-hidden="true">
                        <path
                          d={pctSparkPath}
                          fill="none"
                          stroke="#84cc16"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </div>

                  {/* Card 4: Active Meters & Selected Month Readout */}
                  <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-500">
                          Active Meters · {safeSelectedMonth}
                        </div>
                        <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-lime-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-lime-500" aria-hidden="true" />
                          <span>Verified read-only</span>
                        </div>
                      </div>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#111810] tabular-nums">
                        {filteredConsumers.length} Units
                      </span>
                    </div>

                    <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#111810] tabular-nums">
                      {formatINR(activeMonthTotalEb, false)}
                    </div>

                    <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                      Top unit:{' '}
                      <span className="font-semibold text-[#111810]">
                        {topConsumer ? topConsumer.location : '—'}
                      </span>
                      {topConsumer && (
                        <span className="ml-1 font-mono text-slate-400 tabular-nums">
                          ({topConsumer.serviceNumber})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Tall Electric-Lime Hero Readiness Card (Aura Signature Card) */}
                <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-b from-[#e4f9b0] via-[#c7f45b] to-[#84cc16] p-6 text-[#13200b] xl:col-span-4">
                  {/* Soft radial halo glow */}
                  <div
                    className="pointer-events-none absolute -top-10 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-white/45 blur-3xl"
                    aria-hidden="true"
                  />

                  <div className="relative flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-[11px] font-semibold text-[#13200b]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#13200b]" aria-hidden="true" />
                      <span>EB Efficiency · {fy}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => scrollToRegister('monthly')}
                      aria-label="Jump to monthly matrix"
                      className="no-print flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-[#13200b] hover:bg-white"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Center Glow Ring */}
                  <div className="relative my-6 flex items-center justify-center">
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white/35 ring-1 ring-white/70 backdrop-blur-xs">
                      <Zap className="h-9 w-9 text-[#13200b]" aria-hidden="true" />
                    </div>
                  </div>

                  <div className="relative">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#13200b]/75">
                      EB % of Turnover
                    </div>
                    <div className="mt-1 font-mono text-5xl font-bold tracking-tight text-[#13200b] tabular-nums">
                      {formatPct(grandEbPct, 2)}
                    </div>
                    <p className="mt-2 text-xs font-medium text-[#13200b]/85 leading-relaxed">
                      {grandEbPct === null
                        ? 'Upload Excel or PDF bills and monthly turnover to evaluate efficiency.'
                        : isOverCap
                        ? `Above target cap (${settings.ebTargetPct}%) by ${capDiff?.toFixed(2)}%. Review high-load units below.`
                        : `Within target ceiling of ${settings.ebTargetPct}% — ${Math.abs(capDiff ?? 0).toFixed(2)}% headroom remaining.`}
                    </p>

                    {/* Dot-Matrix Cap Meter */}
                    <div className="mt-4 grid grid-cols-16 gap-1" aria-hidden="true">
                      {Array.from({ length: 16 }).map((_, i) => {
                        const lit = i < Math.round(capRatio * 16);
                        return (
                          <span
                            key={i}
                            className={`h-1.5 rounded-full ${
                              lit ? 'bg-[#13200b]' : 'bg-[#13200b]/20'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Centered Notch Divider Between Light Sheet & Obsidian Deck */}
            <div className="relative bg-[#10140f]">
              <div className="mx-auto flex h-4 w-20 items-center justify-center rounded-b-2xl bg-[#f8faf7] shadow-xs">
                <span className="h-1 w-6 rounded-full bg-slate-300" aria-hidden="true" />
              </div>
            </div>

            {/* BOTTOM DEEP OBSIDIAN DECK */}
            <div className="bg-[#10140f] px-5 pb-6 pt-3 text-slate-100 sm:px-7">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left Column: Facility Group Checklist (Aura "Program") */}
                <div className="lg:col-span-3 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Facility Groups</h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Filter meters by plant division
                    </p>

                    <div className="mt-4 space-y-2">
                      {groupCountsAndTotals.map((g) => {
                        const active = selectedGroupFilter === g.key;
                        const share = g.key === 'all' ? 100 : (g.amount / allEbTotal) * 100;
                        return (
                          <button
                            key={g.key}
                            type="button"
                            onClick={() => setSelectedGroupFilter(g.key)}
                            className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                              active
                                ? 'border-[#a3e635]/60 bg-[#1a2216]'
                                : 'border-white/10 bg-[#161b14] hover:border-white/20'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                  active
                                    ? 'bg-[#c4f934] text-[#13200b]'
                                    : 'border border-white/25 text-transparent'
                                }`}
                              >
                                <Check className="h-3 w-3" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-white leading-snug">
                                  {g.label}
                                </div>
                                <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                                  {g.count} meters · {formatCompactINR(g.amount)}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                                active ? 'text-[#c4f934]' : 'text-slate-400'
                              }`}
                            >
                              {allEbTotal > 1 ? `${share.toFixed(0)}%` : '0%'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Subtle progress summary bar */}
                  <div className="mt-4">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#c4f934]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              ((groupCountsAndTotals.find((g) => g.key === selectedGroupFilter)?.amount ?? 0) /
                                allEbTotal) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                      <span>{filteredConsumers.length} active</span>
                      <span>{formatINR(grandEb, false)} YTD</span>
                    </div>
                  </div>
                </div>

                {/* Center Column: Top / Active Service Units (Aura "Recommended for you") */}
                <div className="lg:col-span-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Active Service Units
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {selectedGroupFilter === 'all'
                          ? `Top load meters for ${safeSelectedMonth}`
                          : `Filtered division · ${filteredConsumers.length} connection(s)`}
                      </p>
                    </div>

                    <div className="no-print flex items-center gap-2">
                      {sortedFilteredConsumers.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setShowAllUnits((v) => !v)}
                          className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
                        >
                          {showAllUnits
                            ? 'Show Top 3'
                            : `View all (${sortedFilteredConsumers.length})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => scrollToRegister('directory')}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-[#c4f934] hover:bg-white/10 whitespace-nowrap shrink-0"
                      >
                        <span>Full table</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {visibleDeckUnits.map((c, idx) => {
                      const monthVal = activeMonthBills[c.id] ?? 0;
                      const ytdVal = consumerTotals[c.id] ?? 0;
                      const sharePct = grandEb > 0 ? (ytdVal / grandEb) * 100 : 0;
                      const isHero = idx === 0 && !showAllUnits;

                      return (
                        <div
                          key={c.id}
                          className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                            isHero
                              ? 'border-[#a3e635]/60 bg-gradient-to-b from-[#233217] via-[#1c2814] to-[#2e4414] text-white'
                              : 'border-white/10 bg-[#181e16] text-slate-100 hover:border-white/25'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`font-mono text-[11px] font-semibold tabular-nums ${
                                  isHero ? 'text-[#c4f934]' : 'text-slate-300'
                                }`}
                              >
                                {c.serviceNumber}
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                                  isHero
                                    ? 'bg-[#c4f934] text-[#13200b]'
                                    : 'bg-white/10 text-slate-300'
                                }`}
                              >
                                {sharePct.toFixed(1)}%
                              </span>
                            </div>

                            <h4 className="mt-2.5 text-sm font-semibold text-white leading-snug">
                              {c.location}
                            </h4>
                            <p className="mt-1 font-mono text-[11px] text-slate-300/80 leading-snug">
                              {c.plotNo}
                            </p>
                          </div>

                          <div className="mt-4 border-t border-white/10 pt-3">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[10px] uppercase tracking-wide text-slate-400">
                                {safeSelectedMonth}
                              </span>
                              <span className="font-mono text-sm font-bold text-white tabular-nums">
                                {formatINR(monthVal, false)}
                              </span>
                            </div>
                            <div className="mt-1 flex items-baseline justify-between gap-2">
                              <span className="text-[10px] uppercase tracking-wide text-slate-400">
                                YTD Total
                              </span>
                              <span
                                className={`font-mono text-xs font-semibold tabular-nums ${
                                  isHero ? 'text-[#c4f934]' : 'text-slate-200'
                                }`}
                              >
                                {formatINR(ytdVal, false)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Cap Utilization Radial Gauge (Aura "Practice rhythm") */}
                <div className="lg:col-span-3 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Cap Utilization</h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Target ceiling {settings.ebTargetPct}% of turnover
                    </p>

                    <div className="mt-3 flex flex-col items-center">
                      <svg viewBox="0 0 200 116" className="w-full max-w-[230px]" aria-hidden="true">
                        {Array.from({ length: totalTicks }).map((_, i) => {
                          const angleDeg = -180 + (i / (totalTicks - 1)) * 180;
                          const rad = (angleDeg * Math.PI) / 180;
                          const r1 = 70;
                          const r2 = 84;
                          const x1 = gx + r1 * Math.cos(rad);
                          const y1 = gy + r1 * Math.sin(rad);
                          const x2 = gx + r2 * Math.cos(rad);
                          const y2 = gy + r2 * Math.sin(rad);
                          const lit = i < activeTickCount;
                          return (
                            <line
                              key={i}
                              x1={x1}
                              y1={y1}
                              x2={x2}
                              y2={y2}
                              stroke={
                                lit
                                  ? isOverCap
                                    ? '#f87171'
                                    : '#c4f934'
                                  : 'rgba(255,255,255,0.16)'
                              }
                              strokeWidth="3"
                              strokeLinecap="round"
                            />
                          );
                        })}
                        {/* Needle */}
                        <line
                          x1={gx}
                          y1={gy}
                          x2={nx}
                          y2={ny}
                          stroke="#f8fafc"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                        <circle
                          cx={nx}
                          cy={ny}
                          r="4"
                          fill={isOverCap ? '#f87171' : '#c4f934'}
                        />
                        <circle cx={gx} cy={gy} r="5" fill="#10140f" stroke="#f8fafc" strokeWidth="2" />
                        <text
                          x="22"
                          y="112"
                          className="fill-slate-400 font-mono text-[9px] tabular-nums"
                        >
                          0%
                        </text>
                        <text
                          x="178"
                          y="112"
                          textAnchor="end"
                          className="fill-slate-400 font-mono text-[9px] tabular-nums"
                        >
                          {gaugeMaxPct.toFixed(0)}%
                        </text>
                      </svg>

                      <div className="-mt-1 text-center">
                        <div className="font-mono text-2xl font-bold text-white tabular-nums">
                          {formatPct(grandEbPct, 2)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {withinCapMonthsCount} of {activeMonths.length} active months within cap
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 12-Month Cap Streak Dots */}
                  <div className="mt-4 rounded-xl border border-white/10 bg-[#181e16] px-3 py-2.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-2">
                      <span>{withinCapMonthsCount}-mo cap streak</span>
                      <span className="font-mono tabular-nums">FY {fy.replace('FY ', '')}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      {monthlyEbSummary.map((m) => {
                        const isOver = m.ebPct !== null && m.ebPct > settings.ebTargetPct;
                        const isOk = m.ebPct !== null && !isOver;
                        return (
                          <button
                            key={m.month}
                            type="button"
                            onClick={() => setSelectedMonth(m.month)}
                            title={`${m.month}: ${formatPct(m.ebPct, 2)}`}
                            className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold transition-colors ${
                              isOk
                                ? 'bg-[#c4f934] text-[#13200b]'
                                : isOver
                                ? 'bg-red-500 text-white'
                                : 'bg-white/10 text-slate-400'
                            }`}
                          >
                            {m.shortLabel.charAt(0)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Obsidian Summary Control Strip */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#181e16] px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#c4f934] text-[#13200b]">
                    <Zap className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {safeSelectedMonth} · Read-Only EB Statement
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      Total {formatINR(activeMonthTotalEb, false)} · Turnover {formatCompactINR(activeMonthTurnover)} ·{' '}
                      <span className={activeMonthEbPct !== null && activeMonthEbPct > settings.ebTargetPct ? 'text-red-400' : 'text-[#c4f934]'}>
                        {formatPct(activeMonthEbPct, 2)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="no-print flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCycleMonth(-1)}
                    aria-label="Previous month statement"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToRegister('monthly')}
                    className="rounded-full bg-[#c4f934] px-3.5 py-1.5 text-xs font-semibold text-[#13200b] hover:brightness-95 whitespace-nowrap shrink-0"
                  >
                    Open Matrix
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCycleMonth(1)}
                    aria-label="Next month statement"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* ─── READ-ONLY SERVICE NO / PLOT NO REPORT + MONTHLY MATRIX ─── */}
          <div
            ref={registerRef}
            className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="no-print flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setSubTab('directory')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    subTab === 'directory'
                      ? 'bg-[#0f1e36] text-white shadow-xs dark:bg-[#c4f934] dark:text-[#0f1e36]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Service No & Plot Report ({filteredConsumers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('monthly')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    subTab === 'monthly'
                      ? 'bg-[#0f1e36] text-white shadow-xs dark:bg-[#c4f934] dark:text-[#0f1e36]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Month-Wise Turnover vs EB %
                </button>
              </div>

              {subTab === 'directory' && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Statement Month:</span>
                  </span>
                  <select
                    value={safeSelectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    aria-label="Select month for EB statement"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0f1e36] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {rows.map((r) => (
                      <option key={r.id} value={r.month}>
                        {r.month}
                      </option>
                    ))}
                  </select>
                  <span className="hidden sm:inline font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {safeSelectedMonth}: {formatINR(activeMonthTotalEb, false)} / {formatCompactINR(activeMonthTurnover)} (
                    <strong>{formatPct(activeMonthEbPct, 2)}</strong>)
                  </span>
                </div>
              )}
            </div>

            {subTab === 'directory' ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">S.No</th>
                      <th scope="col" className="px-3 py-3 whitespace-nowrap">Service Number</th>
                      <th scope="col" className="px-3 py-3 min-w-[200px]">Individual Unit / Location</th>
                      <th scope="col" className="px-3 py-3 min-w-[180px]">Proper Plot / Survey No</th>
                      <th scope="col" className="px-3 py-3 min-w-[240px]">Full Address</th>
                      <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                        {safeSelectedMonth} EB (₹)
                      </th>
                      <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">YTD EB Total</th>
                      <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Share %</th>
                      <th scope="col" className="no-print px-3 py-3 text-center whitespace-nowrap">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredConsumers.map((c, idx) => {
                      const monthVal = activeMonthBills[c.id] ?? 0;
                      const ytdVal = consumerTotals[c.id] ?? 0;
                      const sharePct = grandEb > 0 ? (ytdVal / grandEb) * 100 : 0;

                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                          <td className="px-3 py-3 font-mono font-semibold text-[#0f1e36] dark:text-[#c4f934] tabular-nums whitespace-nowrap">
                            {c.serviceNumber}
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-900 dark:text-white leading-snug">
                            {c.location}
                          </td>
                          <td className="px-3 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                            {c.plotNo}
                          </td>
                          <td className="px-3 py-3 text-slate-600 dark:text-slate-400 leading-snug">
                            {c.address}
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <span
                              className="inline-block min-w-[92px] rounded-md border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums select-text dark:border-slate-800 dark:bg-slate-950/60 dark:text-white"
                              title="Read-only value — bulk upload Excel or PDF to update"
                            >
                              {formatINR(monthVal, false)}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {formatINR(ytdVal, false)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {sharePct.toFixed(1)}%
                          </td>
                          <td className="no-print px-3 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteConsumer(c.id);
                                onNotify(`Removed service ${c.serviceNumber}.`);
                              }}
                              aria-label={`Remove ${c.location}`}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-[#0f1e36] text-white dark:border-slate-700 dark:bg-[#10140f]">
                      <th scope="row" colSpan={5} className="px-4 py-3 text-left font-semibold">
                        Grand Total ({filteredConsumers.length} Services)
                      </th>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(activeMonthTotalEb, false)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(grandEb, false)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-[#c4f934] tabular-nums whitespace-nowrap">
                        100.0%
                      </td>
                      <td className="no-print px-3 py-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                      <th
                        scope="col"
                        className="sticky left-0 z-10 bg-slate-50 px-4 py-3.5 align-top font-semibold whitespace-nowrap dark:bg-slate-950"
                      >
                        Month
                      </th>
                      <th scope="col" className="px-3 py-3.5 text-right align-top font-semibold whitespace-nowrap">
                        Monthly Turnover
                      </th>
                      {filteredConsumers.map((c) => (
                        <th
                          key={c.id}
                          scope="col"
                          className="min-w-[190px] border-l border-slate-200 px-3 py-3 text-right align-top dark:border-slate-800"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                            {c.location}
                          </div>
                          <div className="mt-1 font-mono text-[10px] font-medium text-[#0f1e36] dark:text-[#c4f934]">
                            Service: {c.serviceNumber}
                          </div>
                          <div className="mt-0.5 text-[10px] font-normal text-slate-500 dark:text-slate-400 leading-snug">
                            {c.plotNo}
                          </div>
                        </th>
                      ))}
                      <th
                        scope="col"
                        className="border-l border-slate-200 px-3 py-3.5 text-right align-top font-semibold text-slate-900 dark:border-slate-800 dark:text-white whitespace-nowrap"
                      >
                        Total EB Charges
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-3.5 text-right align-top font-semibold text-[#0f1e36] dark:text-[#c4f934] whitespace-nowrap"
                      >
                        EB % of Sales
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {monthlyEbSummary.map((m) => {
                      const pct = m.ebPct;
                      let pctClass =
                        'text-[#13200b] bg-[#e4f9b0] dark:text-[#c4f934] dark:bg-lime-950/50';
                      let PctIcon = ArrowDown;
                      if (pct !== null && pct > settings.ebTargetPct) {
                        pctClass =
                          'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-950/50';
                        PctIcon = ArrowUp;
                      } else if (pct !== null && pct > settings.ebTargetPct * 0.75) {
                        pctClass =
                          'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/50';
                        PctIcon = ArrowRight;
                      }

                      return (
                        <tr key={m.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <th
                            scope="row"
                            className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                          >
                            {m.month}
                          </th>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatINR(m.turnover, false)}
                          </td>

                          {filteredConsumers.map((c) => {
                            const val = m.bills[c.id] ?? 0;
                            return (
                              <td
                                key={c.id}
                                className="border-l border-slate-100 px-3 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap dark:border-slate-800 dark:text-slate-300"
                              >
                                {formatINR(val, false)}
                              </td>
                            );
                          })}

                          <td className="border-l border-slate-200 bg-slate-50 px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap dark:border-slate-800 dark:bg-slate-950/50 dark:text-white">
                            {formatINR(m.totalEb, false)}
                          </td>

                          {pct === null ? (
                            <td className="px-3 py-2.5 text-right font-mono text-slate-400 tabular-nums">
                              —
                            </td>
                          ) : (
                            <td
                              className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${pctClass}`}
                            >
                              <span className="inline-flex items-center justify-end gap-1">
                                <PctIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{formatPct(pct, 2)}</span>
                              </span>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>

                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-[#0f1e36] text-white dark:border-slate-700 dark:bg-[#10140f]">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 bg-[#0f1e36] px-4 py-3 font-semibold whitespace-nowrap dark:bg-[#10140f]"
                      >
                        Grand Total
                      </th>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(grandTurnover, false)}
                      </td>
                      {filteredConsumers.map((c) => (
                        <td
                          key={c.id}
                          className="border-l border-white/10 px-3 py-3 text-right font-mono font-medium text-slate-200 tabular-nums whitespace-nowrap"
                        >
                          {formatINR(consumerTotals[c.id] ?? 0, false)}
                        </td>
                      ))}
                      <td className="border-l border-white/15 px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(grandEb, false)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-[#c4f934] tabular-nums whitespace-nowrap">
                        {formatPct(grandEbPct, 2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Add Consumer Connection Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="eb-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 id="eb-modal-title" className="text-base font-semibold text-[#0f1e36] dark:text-white">
                Add EB Service Connection
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateConsumer} className="space-y-4 px-6 py-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Service Number
                </label>
                <input
                  type="text"
                  required
                  value={newConsumer.serviceNumber}
                  onChange={(e) => setNewConsumer({ ...newConsumer, serviceNumber: e.target.value })}
                  placeholder="e.g. 90540102271"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Individual Unit / Location Name
                </label>
                <input
                  type="text"
                  required
                  value={newConsumer.location}
                  onChange={(e) => setNewConsumer({ ...newConsumer, location: e.target.value })}
                  placeholder="e.g. SVJ Lasertech — Laser Unit"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Proper Plot No / Survey No
                </label>
                <input
                  type="text"
                  required
                  value={newConsumer.plotNo}
                  onChange={(e) => setNewConsumer({ ...newConsumer, plotNo: e.target.value })}
                  placeholder="e.g. Plot No. 16, S.No. 61/2A1A1"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Full Address
                </label>
                <textarea
                  rows={2}
                  value={newConsumer.address}
                  onChange={(e) => setNewConsumer({ ...newConsumer, address: e.target.value })}
                  placeholder="Vellanoor Industrial Estate, Vellanur, Avadi"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-[#c4f934] hover:bg-[#1a2f52]"
                >
                  Add Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
