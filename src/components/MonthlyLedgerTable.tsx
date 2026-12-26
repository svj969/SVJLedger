import { ArrowDown, ArrowRight, ArrowUp, Download, FileSpreadsheet, Pencil, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { ComputedMonthRow, MonthEntry, ThresholdSettings } from '../types/salary';
import {
  downloadSalaryExcelTemplate,
  parseSalarySpreadsheet,
  readSpreadsheetRows,
} from '../utils/excel';
import { formatINR, formatPct } from '../utils/formatters';

interface MonthlyLedgerTableProps {
  orgLabel?: string;
  fy: string;
  rows: ComputedMonthRow[];
  grandTotal: ComputedMonthRow;
  settings: ThresholdSettings;
  onUpdateField: (
    monthId: string,
    field: keyof Omit<MonthEntry, 'id' | 'month'>,
    value: number
  ) => void;
  onOpenMonthDrawer: (row: ComputedMonthRow) => void;
  onExportCsv?: () => void;
  onReplaceRows?: (newRows: MonthEntry[]) => void;
  onNotify?: (msg: string) => void;
}

type EditableField = keyof Omit<MonthEntry, 'id' | 'month'>;

function PctCell({
  pct,
  threshold,
  isNet = false,
}: {
  pct: number | null;
  threshold: number;
  isNet?: boolean;
}) {
  if (pct === null) {
    return (
      <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-xs text-slate-400 dark:text-slate-600 tabular-nums">
        —
      </td>
    );
  }

  let tone = 'text-emerald-700 bg-emerald-50/70 dark:text-emerald-300 dark:bg-emerald-950/40';
  let Icon = ArrowDown;
  let srStatus = 'Optimal';

  if (pct > threshold) {
    tone = 'text-red-700 bg-red-50/80 dark:text-red-300 dark:bg-red-950/40';
    Icon = ArrowUp;
    srStatus = 'High';
  } else if (pct > threshold * 0.75) {
    tone = 'text-amber-700 bg-amber-50/70 dark:text-amber-300 dark:bg-amber-950/40';
    Icon = ArrowRight;
    srStatus = 'Watch';
  }

  return (
    <td
      className={`whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-xs tabular-nums ${tone} ${
        isNet ? 'font-semibold' : 'font-medium'
      }`}
    >
      <span className="inline-flex items-center justify-end gap-1">
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{formatPct(pct, isNet ? 1 : 2)}</span>
        <span className="sr-only">({srStatus})</span>
      </span>
    </td>
  );
}

export function MonthlyLedgerTable({
  orgLabel = 'Jayam & SVJ Group',
  fy,
  rows,
  grandTotal,
  settings,
  onUpdateField,
  onOpenMonthDrawer,
  onExportCsv,
  onReplaceRows,
  onNotify,
}: MonthlyLedgerTableProps) {
  const [showOnlyActive, setShowOnlyActive] = useState(false);
  const [editingCell, setEditingCell] = useState<{
    monthId: string;
    field: EditableField;
  } | null>(null);
  const [draftValue, setDraftValue] = useState<string>('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onReplaceRows) return;
    try {
      const sheetRows = await readSpreadsheetRows(file);
      const parsed = parseSalarySpreadsheet(sheetRows, fy);
      const hasAnyValue = parsed.some((r) => r.turnover > 0 || r.staffSalary > 0 || r.dSalary > 0);
      if (!hasAnyValue) {
        onNotify?.('No valid monthly salary rows found. Download the Template (.xlsx) and fill in amounts.');
        return;
      }
      onReplaceRows(parsed);
      onNotify?.(`Imported ${fy} Salary & Turnover ledger from ${file.name}.`);
    } catch {
      onNotify?.('Could not read file. Upload a valid .xlsx, .xls, or .csv sheet.');
    }
  };

  const displayedRows = showOnlyActive
    ? rows.filter((r) => r.turnover > 0 || r.netSalary > 0)
    : rows;

  const startEdit = (monthId: string, field: EditableField, currentValue: number) => {
    setEditingCell({ monthId, field });
    setDraftValue(currentValue === 0 ? '' : String(currentValue));
  };

  const commitEdit = () => {
    if (!editingCell) return;
    const parsed = Number(draftValue.replace(/,/g, '').trim());
    const safeVal = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    onUpdateField(editingCell.monthId, editingCell.field, safeVal);
    setEditingCell(null);
  };

  const renderEditableCurrency = (
    row: ComputedMonthRow,
    field: EditableField,
    value: number,
    readOnlyNote?: string
  ) => {
    const isEditing =
      editingCell?.monthId === row.id && editingCell?.field === field;

    if (readOnlyNote) {
      return (
        <td
          title={readOnlyNote}
          className="whitespace-nowrap bg-slate-50/60 px-3 py-2.5 text-right font-mono text-xs font-medium text-slate-800 tabular-nums dark:bg-slate-800/40 dark:text-slate-200"
        >
          {formatINR(value, false)}
        </td>
      );
    }

    if (isEditing) {
      return (
        <td className="whitespace-nowrap px-1.5 py-1.5 text-right">
          <input
            type="number"
            min="0"
            step="100"
            autoFocus
            aria-label={`${row.month} ${field}`}
            value={draftValue}
            onChange={(e) => setDraftValue(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitEdit();
              if (e.key === 'Escape') setEditingCell(null);
            }}
            className="w-28 rounded border border-blue-600 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 tabular-nums focus:outline-none dark:bg-slate-950 dark:text-white"
          />
        </td>
      );
    }

    return (
      <td className="whitespace-nowrap px-1 py-1 text-right">
        <button
          type="button"
          onClick={() => startEdit(row.id, field, value)}
          title="Click to edit amount"
          className="w-full rounded px-2 py-1.5 text-right font-mono text-xs text-slate-800 tabular-nums transition-colors hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-200 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"
        >
          {formatINR(value, false)}
        </button>
      </td>
    );
  };

  return (
    <section
      aria-label="Monthly Salary and Turnover Ledger"
      className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {orgLabel} — Month-Wise Salary % Ledger ({fy})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Click any rupee cell to edit inline ·{' '}
            {settings.tSalaryMode === 'auto'
              ? 'T.Salary auto-sums Staff + Bihari + Bengali + RSS Fabrication'
              : 'T.Salary is in Manual Entry mode'}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {onReplaceRows && (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,text/csv"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => downloadSalaryExcelTemplate(orgLabel, fy, rows)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Template</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import</span>
              </button>
            </>
          )}
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          )}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setShowOnlyActive(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                !showOnlyActive
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              All 12 Months
            </button>
            <button
              type="button"
              onClick={() => setShowOnlyActive(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showOnlyActive
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Active Only
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-4 py-3 whitespace-nowrap dark:bg-slate-950">
                Month
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                Monthly Turnover
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                Staff Salary
              </th>
              <th scope="col" className="px-2.5 py-3 text-right whitespace-nowrap">
                Staff %
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                Bihari Salary
              </th>
              <th scope="col" className="px-2.5 py-3 text-right whitespace-nowrap">
                Bihari %
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                Bengali Salary
              </th>
              <th scope="col" className="px-2.5 py-3 text-right whitespace-nowrap">
                Bengali %
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                RSS Fabrication
              </th>
              <th scope="col" className="px-2.5 py-3 text-right whitespace-nowrap">
                RSS %
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                T.Salary
              </th>
              <th scope="col" className="px-2.5 py-3 text-right whitespace-nowrap">
                T.Sal %
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                D.Salary
              </th>
              <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
                Net Salary
              </th>
              <th scope="col" className="px-2.5 py-3 text-right whitespace-nowrap">
                Net %
              </th>
              <th scope="col" className="no-print px-3 py-3 text-center whitespace-nowrap">
                Edit
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayedRows.length === 0 ? (
              <tr>
                <td colSpan={16} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  No active months recorded yet for {fy}. Switch to All 12 Months or click Update Month to enter figures.
                </td>
              </tr>
            ) : (
              displayedRows.map((row) => (
                <tr
                  key={row.id}
                  className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-slate-100 bg-white px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                  >
                    {row.month}
                  </th>

                  {renderEditableCurrency(row, 'turnover', row.turnover)}
                  {renderEditableCurrency(row, 'staffSalary', row.staffSalary)}
                  <PctCell pct={row.staffPct} threshold={settings.categoryWarnPct} />

                  {renderEditableCurrency(row, 'bihariSalary', row.bihariSalary)}
                  <PctCell pct={row.bihariPct} threshold={settings.categoryWarnPct} />

                  {renderEditableCurrency(row, 'bengaliSalary', row.bengaliSalary)}
                  <PctCell pct={row.bengaliPct} threshold={settings.categoryWarnPct} />

                  {renderEditableCurrency(row, 'rssFabrication', row.rssFabrication)}
                  <PctCell pct={row.rssPct} threshold={settings.categoryWarnPct} />

                  {renderEditableCurrency(
                    row,
                    'tSalaryManual',
                    row.tSalary,
                    settings.tSalaryMode === 'auto'
                      ? 'Auto-summed from Staff + Bihari + Bengali + RSS Fabrication'
                      : undefined
                  )}
                  <PctCell pct={row.tSalaryPct} threshold={settings.netTargetPct * 0.75} />

                  {renderEditableCurrency(row, 'dSalary', row.dSalary)}

                  <td className="whitespace-nowrap bg-slate-50/60 px-3 py-2.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums dark:bg-slate-800/40 dark:text-white">
                    {formatINR(row.netSalary, false)}
                  </td>
                  <PctCell
                    pct={row.netSalaryPct}
                    threshold={settings.netTargetPct}
                    isNet
                  />

                  <td className="no-print whitespace-nowrap px-3 py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => onOpenMonthDrawer(row)}
                      aria-label={`Edit ${row.month}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>

          <tfoot>
            <tr className="border-t-2 border-slate-300 bg-slate-900 text-white dark:border-slate-700 dark:bg-slate-950">
              <th
                scope="row"
                className="sticky left-0 z-10 bg-slate-900 px-4 py-3 font-semibold whitespace-nowrap dark:bg-slate-950"
              >
                Grand Total
              </th>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                {formatINR(grandTotal.turnover, false)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-medium tabular-nums">
                {formatINR(grandTotal.staffSalary, false)}
              </td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                {formatPct(grandTotal.staffPct, 1)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-medium tabular-nums">
                {formatINR(grandTotal.bihariSalary, false)}
              </td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                {formatPct(grandTotal.bihariPct, 1)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-medium tabular-nums">
                {formatINR(grandTotal.bengaliSalary, false)}
              </td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                {formatPct(grandTotal.bengaliPct, 1)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-medium tabular-nums">
                {formatINR(grandTotal.rssFabrication, false)}
              </td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                {formatPct(grandTotal.rssPct, 1)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                {formatINR(grandTotal.tSalary, false)}
              </td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs text-emerald-300 tabular-nums">
                {formatPct(grandTotal.tSalaryPct, 1)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-medium tabular-nums">
                {formatINR(grandTotal.dSalary, false)}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                {formatINR(grandTotal.netSalary, false)}
              </td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs font-semibold text-amber-300 tabular-nums">
                {formatPct(grandTotal.netSalaryPct, 1)}
              </td>
              <td className="no-print px-3 py-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
