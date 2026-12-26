import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MonthEntry, TSalaryMode } from '../types/salary';
import { calcSafePct, formatINR, formatPct } from '../utils/formatters';

interface MonthEditorDrawerProps {
  isOpen: boolean;
  rows: MonthEntry[];
  initialMonthId: string | null;
  tSalaryMode: TSalaryMode;
  onClose: () => void;
  onSaveMonth: (updated: MonthEntry) => void;
}

export function MonthEditorDrawer({
  isOpen,
  rows,
  initialMonthId,
  tSalaryMode,
  onClose,
  onSaveMonth,
}: MonthEditorDrawerProps) {
  const [selectedId, setSelectedId] = useState<string>(
    initialMonthId ?? rows[0]?.id ?? ''
  );
  const [form, setForm] = useState<MonthEntry | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const targetId = initialMonthId ?? rows[0]?.id ?? '';
    setSelectedId(targetId);
    const found = rows.find((r) => r.id === targetId) ?? rows[0] ?? null;
    setForm(found ? { ...found } : null);
  }, [isOpen, initialMonthId, rows]);

  if (!isOpen || !form) return null;

  const handleSelectMonth = (id: string) => {
    setSelectedId(id);
    const found = rows.find((r) => r.id === id);
    if (found) setForm({ ...found });
  };

  const updateNum = (field: keyof Omit<MonthEntry, 'id' | 'month'>, raw: string) => {
    const val = Number(raw);
    setForm((prev) =>
      prev ? { ...prev, [field]: Number.isFinite(val) && val >= 0 ? val : 0 } : prev
    );
  };

  const autoTSalary =
    form.staffSalary + form.bihariSalary + form.bengaliSalary + form.rssFabrication;
  const effectiveTSalary = tSalaryMode === 'auto' ? autoTSalary : form.tSalaryManual;
  const netSalary = effectiveTSalary + form.dSalary;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveMonth(form);
    onClose();
  };

  const fields: Array<{
    key: keyof Omit<MonthEntry, 'id' | 'month'>;
    label: string;
    disabled?: boolean;
    hint?: string;
  }> = [
    { key: 'turnover', label: 'Monthly Turnover (Sales)' },
    { key: 'staffSalary', label: 'Staff Salary' },
    { key: 'bihariSalary', label: 'Bihari Salary' },
    { key: 'bengaliSalary', label: 'Bengali Salary' },
    { key: 'rssFabrication', label: 'RSS Fabrication' },
    {
      key: 'tSalaryManual',
      label: 'T.Salary',
      disabled: tSalaryMode === 'auto',
      hint:
        tSalaryMode === 'auto'
          ? 'Auto-calculated from the 4 heads above'
          : 'Manual override enabled',
    },
    { key: 'dSalary', label: 'D.Salary' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="month-editor-title"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 id="month-editor-title" className="text-base font-semibold text-slate-900 dark:text-white">
              Update Monthly Figures
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter turnover and salary amounts in INR (₹)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto px-6 py-5">
          <div className="mb-5">
            <label htmlFor="drawer-month-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Fiscal Month
            </label>
            <select
              id="drawer-month-select"
              value={selectedId}
              onChange={(e) => handleSelectMonth(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.month}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-4">
            {fields.map((f) => {
              const displayValue =
                f.key === 'tSalaryManual' && tSalaryMode === 'auto'
                  ? autoTSalary
                  : form[f.key];
              const pct =
                f.key === 'turnover'
                  ? null
                  : calcSafePct(displayValue, form.turnover);

              return (
                <div key={f.key}>
                  <div className="flex items-baseline justify-between">
                    <label
                      htmlFor={`field-${f.key}`}
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {f.label}
                    </label>
                    {pct !== null && (
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatPct(pct, 2)} of sales
                      </span>
                    )}
                  </div>
                  <input
                    id={`field-${f.key}`}
                    type="number"
                    min="0"
                    step="1"
                    disabled={f.disabled}
                    value={displayValue === 0 && !f.disabled ? '' : displayValue}
                    placeholder="0"
                    onChange={(e) => updateNum(f.key, e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-right font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-50 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:disabled:bg-slate-800/50 dark:disabled:text-slate-400"
                  />
                  {f.hint && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{f.hint}</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Computed Net Salary (T.Salary + D.Salary)</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatINR(netSalary, false)}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Net Salary % of Monthly Turnover</span>
              <span className="font-mono text-sm font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                {formatPct(calcSafePct(netSalary, form.turnover), 2)}
              </span>
            </div>
          </div>

          <div className="mt-auto flex items-center justify-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Save Month
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
