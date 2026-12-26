import { DatabaseBackup, Download, FileSpreadsheet, FolderArchive, Printer, RotateCcw, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { ComputedMonthRow, MonthEntry, OrganizationStore, ThresholdSettings, TSalaryMode } from '../types/salary';
import { parseSalarySpreadsheet, readSpreadsheetRows } from '../utils/excel';
import { extractPdfTableData, parseSalaryPdfLines } from '../utils/pdf';
import { exportRowsToCsv, parseCsvToMonthEntries } from '../utils/formatters';

interface DataManagementPanelProps {
  orgLabel: string;
  fy: string;
  fullStore: OrganizationStore;
  rows: ComputedMonthRow[];
  grandTotal: ComputedMonthRow;
  settings: ThresholdSettings;
  onUpdateSettings: (next: ThresholdSettings) => void;
  onReplaceFyRows: (entries: MonthEntry[], modeOverride?: TSalaryMode) => void;
  onImportFullBackup: (store: OrganizationStore) => void;
  onResetBlank: () => void;
  onLoadSample: () => void;
  onLoadSheetTemplate: () => void;
  onNotify: (msg: string) => void;
}

export function DataManagementPanel({
  orgLabel,
  fy,
  fullStore,
  rows,
  grandTotal,
  settings,
  onUpdateSettings,
  onReplaceFyRows,
  onImportFullBackup,
  onResetBlank,
  onLoadSample,
  onLoadSheetTemplate,
  onNotify,
}: DataManagementPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState('');

  const handleExportFullBackup = () => {
    try {
      const payload = JSON.stringify(fullStore, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `HR_Ledger_Full_Backup_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      const vehicleCount = Array.isArray(fullStore.vehicles) ? fullStore.vehicles.length : 0;
      const supplierCount = Array.isArray(fullStore.adminContacts) ? fullStore.adminContacts.length : 0;
      onNotify(
        `Exported full workspace backup (${vehicleCount} vehicle${vehicleCount === 1 ? '' : 's'}, ${supplierCount} supplier${supplierCount === 1 ? '' : 's'}).`,
      );
    } catch {
      onNotify('Could not export full backup file.');
    }
  };

  const handleRestoreFullBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        !('branches' in parsed) ||
        !parsed.branches ||
        typeof parsed.branches !== 'object' ||
        Array.isArray(parsed.branches)
      ) {
        onNotify('Invalid backup file. Choose an HR_Ledger_Full_Backup_*.json file exported from this app.');
        return;
      }
      const nextStore = parsed as OrganizationStore;
      onImportFullBackup(nextStore);
      const vehicleCount = Array.isArray(nextStore.vehicles) ? nextStore.vehicles.length : 0;
      const supplierCount = Array.isArray(nextStore.adminContacts) ? nextStore.adminContacts.length : 0;
      onNotify(
        `Restored full backup (${vehicleCount} vehicle${vehicleCount === 1 ? '' : 's'}, ${supplierCount} supplier${supplierCount === 1 ? '' : 's'}) from ${file.name}.`,
      );
    } catch {
      onNotify('Could not read backup file. Upload a valid JSON backup exported from HR Ledger.');
    }
  };

  const handleDownloadCsv = () => {
    const csv = exportRowsToCsv(orgLabel, fy, rows, grandTotal);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orgLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_Salary_vs_Sales_${fy.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${orgLabel} ${fy} ledger as CSV.`);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf')) {
        const { lines } = await extractPdfTableData(file);
        const { entries, matchedMonths } = parseSalaryPdfLines(lines, fy);
        if (matchedMonths === 0) {
          onNotify(`No monthly salary/sales rows found in PDF ${file.name}. Ensure the PDF contains selectable text.`);
          return;
        }
        onReplaceFyRows(entries);
        onNotify(`Imported ${matchedMonths} month(s) from PDF ${file.name} into ${fy}.`);
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const sheetRows = await readSpreadsheetRows(file);
        const parsed = parseSalarySpreadsheet(sheetRows, fy);
        onReplaceFyRows(parsed);
        onNotify(`Imported Excel data from ${file.name} into ${fy}.`);
      } else {
        const text = await file.text();
        const parsed = parseCsvToMonthEntries(text, fy);
        onReplaceFyRows(parsed);
        onNotify(`Imported CSV data from ${file.name} into ${fy}.`);
      }
    } catch {
      onNotify('Could not read file. Upload a valid .xlsx, .xls, .csv, or text-based .pdf file.');
    }
  };

  const handlePasteImport = () => {
    if (!pasteText.trim()) return;
    const parsed = parseCsvToMonthEntries(pasteText, fy);
    onReplaceFyRows(parsed);
    setPasteText('');
    onNotify(`Imported pasted rows into ${fy}.`);
  };

  const vehicleCount = Array.isArray(fullStore.vehicles) ? fullStore.vehicles.length : 0;
  const supplierCount = Array.isArray(fullStore.adminContacts) ? fullStore.adminContacts.length : 0;
  const noteCount = Array.isArray(fullStore.notes) ? fullStore.notes.length : 0;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Full Workspace Backup & Restore (Preview -> Live transfer) */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-lime-300 dark:bg-lime-300 dark:text-slate-950">
              <DatabaseBackup className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Full Workspace Backup & Restore (JSON)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Export all data — including vehicles, photos, policy/PUC/FC/road-tax images, challans, GPS, suppliers, notes, reminders, EB, canteen, and salary ledger — to move data between Preview and your live site.
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium text-slate-600 tabular-nums dark:text-slate-300">
                <span>{vehicleCount} vehicle{vehicleCount === 1 ? '' : 's'}</span>
                <span>{supplierCount} supplier{supplierCount === 1 ? '' : 's'}</span>
                <span>{noteCount} note{noteCount === 1 ? '' : 's'}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportFullBackup}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-lime-300 dark:text-slate-950 dark:hover:bg-lime-200 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export Full Backup (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Restore Backup (.json)</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreFullBackup}
              className="hidden"
            />
          </div>
        </div>
      </div>

      {/* Left: Calculation Rules & Thresholds */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Calculation Rules & % Thresholds
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Configure how T.Salary is computed and when percentage ceilings trigger across both branches.
        </p>

        <div className="mt-5 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              T.Salary Formula Mode
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, tSalaryMode: 'auto' })}
                className={`rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                  settings.tSalaryMode === 'auto'
                    ? 'border-blue-700 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                <div className="font-semibold">Auto-Sum 4 Heads</div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Staff + Bihari + Bengali + RSS
                </div>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, tSalaryMode: 'manual' })}
                className={`rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                  settings.tSalaryMode === 'manual'
                    ? 'border-blue-700 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                <div className="font-semibold">Manual T.Salary</div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Edit T.Salary column directly
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="net-target-pct"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Net Salary % Ceiling
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="net-target-pct"
                  type="number"
                  min="1"
                  max="100"
                  step="0.5"
                  value={settings.netTargetPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      onUpdateSettings({ ...settings, netTargetPct: val });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">%</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Monthly Net Salary % limit.
              </p>
            </div>

            <div>
              <label
                htmlFor="cat-warn-pct"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Per-Head Warning Limit
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="cat-warn-pct"
                  type="number"
                  min="1"
                  max="100"
                  step="0.5"
                  value={settings.categoryWarnPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      onUpdateSettings({ ...settings, categoryWarnPct: val });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">%</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Staff / Bihari / Bengali / RSS cap.
              </p>
            </div>

            <div>
              <label
                htmlFor="eb-target-pct"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                EB Charges % Ceiling
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="eb-target-pct"
                  type="number"
                  min="0.5"
                  max="100"
                  step="0.5"
                  value={settings.ebTargetPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      onUpdateSettings({ ...settings, ebTargetPct: val });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">%</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Monthly EB % of Turnover limit.
              </p>
            </div>

            <div>
              <label
                htmlFor="canteen-target-pct"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Canteen % Ceiling
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="canteen-target-pct"
                  type="number"
                  min="0.5"
                  max="100"
                  step="0.5"
                  value={settings.canteenTargetPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      onUpdateSettings({ ...settings, canteenTargetPct: val });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">%</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Monthly canteen credits % of sales.
              </p>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Quick Templates for {orgLabel} ({fy})
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onLoadSample}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Load 9-Month Sample</span>
              </button>
              <button
                type="button"
                onClick={onLoadSheetTemplate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Load Apr–May Sheet Data</span>
              </button>
              <button
                type="button"
                onClick={onResetBlank}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear {fy} to ₹0</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Excel / CSV Import / Export & Print */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Excel / CSV Import & Reports — {orgLabel}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Upload Excel (.xlsx/.xls) or CSV sheets into {fy}, download formatted reports, or print an executive summary.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download {fy} CSV</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Upload Excel / PDF</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf,text/csv,application/pdf"
            onChange={handleFileUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print Report</span>
          </button>

          <a
            href="/svj-lasertech-project.zip"
            download="hr-ledger-project.zip"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <FolderArchive className="h-4 w-4" aria-hidden="true" />
            <span>Download Project (.zip)</span>
          </a>
        </div>

        <div className="mt-6">
          <label
            htmlFor="paste-excel-csv"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Paste Rows from Excel / CSV
          </label>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Supports tab-separated copy-paste directly from Excel (Month, Turnover, Staff, Bihari, Bengali, RSS, T.Salary, D.Salary).
          </p>
          <textarea
            id="paste-excel-csv"
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Apr-26	1000000	72000	54000	44000	30000	200000	120000"
            className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              disabled={!pasteText.trim()}
              onClick={handlePasteImport}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-blue-700 dark:hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Apply Pasted Rows
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
