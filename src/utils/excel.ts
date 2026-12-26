import * as XLSX from 'xlsx';
import {
  CanteenCreditEntry,
  CanteenUnitId,
  EbConsumer,
  MonthEntry,
} from '../types/salary';
import {
  createBlankFyRows,
  deriveFyMonthFromDate,
  FISCAL_MONTH_LABELS,
} from './formatters';

function toCleanNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  if (typeof raw === 'string') {
    const stripped = raw.replace(/[₹,\s"']/g, '').trim();
    if (!stripped) return 0;
    const n = Number(stripped);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

function excelSerialToDateString(serial: number): string {
  const utcDays = Math.floor(serial - 25569);
  const dt = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(dt.getTime())) return String(serial);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = dt.getUTCDate();
  const mon = months[dt.getUTCMonth()];
  const yr = String(dt.getUTCFullYear()).slice(-2);
  return `${day}-${mon}-${yr}`;
}

export async function readSpreadsheetRows(file: File): Promise<unknown[][]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' }) as unknown[][];
}

/**
 * Parses an uploaded Excel (.xlsx/.xls) or CSV file into EB monthly bills & optional new consumers.
 * Supports TWO common layouts:
 *  1) Wide Month Matrix: Columns = Month, [Turnover], <Service No / Location columns...>
 *  2) Vertical Meter Sheet: Columns = Service No, Unit/Location, Plot No, Address, Month (optional), Amount
 */
export function parseEbSpreadsheet(
  rows: unknown[][],
  fy: string,
  existingConsumers: EbConsumer[],
  defaultMonth: string
): {
  updatedBills: Record<string, Record<string, number>>;
  newConsumers: EbConsumer[];
  importedCount: number;
} {
  const fyLabels = FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'];
  const consumerByService = new Map<string, EbConsumer>(
    existingConsumers.map((c) => [c.serviceNumber.replace(/\s+/g, '').toLowerCase(), c])
  );
  const consumerByName = new Map<string, EbConsumer>(
    existingConsumers.map((c) => [c.location.trim().toLowerCase(), c])
  );
  const updatedBills: Record<string, Record<string, number>> = {};
  const newConsumers: EbConsumer[] = [];
  let importedCount = 0;

  if (rows.length === 0) {
    return { updatedBills, newConsumers, importedCount };
  }

  // Locate header row
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const line = rows[i].map((c) => String(c ?? '').toLowerCase()).join(' ');
    if (
      line.includes('service') ||
      line.includes('consumer') ||
      line.includes('month') ||
      line.includes('plot')
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) headerIdx = 0;
  const headerCells = rows[headerIdx].map((c) => String(c ?? '').trim());
  const headerLower = headerCells.map((h) => h.toLowerCase());

  const hasServiceCol = headerLower.findIndex(
    (h) => h.includes('service') || h.includes('consumer no') || h === 'sc no'
  );
  const isVerticalLayout = hasServiceCol !== -1;

  if (isVerticalLayout) {
    const nameCol = headerLower.findIndex(
      (h, idx) => idx !== hasServiceCol && (h.includes('location') || h.includes('unit') || h.includes('name'))
    );
    const plotCol = headerLower.findIndex((h) => h.includes('plot') || h.includes('survey') || h.includes('s.no'));
    const addrCol = headerLower.findIndex((h) => h.includes('address'));
    const monthCol = headerLower.findIndex((h) => h.includes('month') || h.includes('date'));
    const amtCol = headerLower.findIndex(
      (h) =>
        h.includes('charge') ||
        h.includes('amount') ||
        h.includes('bill') ||
        h.includes('eb') ||
        h.includes('inr')
    );

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;
      const rawService = String(row[hasServiceCol] ?? '').replace(/\.0$/, '').trim();
      if (!rawService || rawService.toLowerCase().includes('total')) continue;

      const normalizedService = rawService.replace(/\s+/g, '').toLowerCase();
      let consumer = consumerByService.get(normalizedService);
      if (!consumer) {
        consumer = {
          id: `eb-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          serviceNumber: rawService,
          location: (nameCol !== -1 ? String(row[nameCol] ?? '').trim() : '') || `Service ${rawService}`,
          plotNo: (plotCol !== -1 ? String(row[plotCol] ?? '').trim() : '') || '—',
          address: (addrCol !== -1 ? String(row[addrCol] ?? '').trim() : '') || '—',
        };
        consumerByService.set(normalizedService, consumer);
        newConsumers.push(consumer);
      }

      if (amtCol !== -1) {
        const amt = toCleanNumber(row[amtCol]);
        let monthLabel = defaultMonth;
        if (monthCol !== -1 && row[monthCol] !== '') {
          const rawM = row[monthCol];
          const strM = typeof rawM === 'number' && rawM > 30000 ? excelSerialToDateString(rawM) : String(rawM);
          monthLabel = deriveFyMonthFromDate(strM, fy) ?? defaultMonth;
        }
        if (amt > 0) {
          updatedBills[monthLabel] = updatedBills[monthLabel] ?? {};
          updatedBills[monthLabel][consumer.id] = amt;
          importedCount++;
        }
      }
    }
  } else {
    // Wide Month-Wise Matrix Layout
    const monthCol = headerLower.findIndex((h) => h.includes('month'));
    const mIdx = monthCol === -1 ? 0 : monthCol;
    const colConsumerMap = new Map<number, EbConsumer>();

    headerCells.forEach((hdr, cIdx) => {
      if (cIdx === mIdx) return;
      const lower = hdr.toLowerCase();
      if (!hdr || lower.includes('turnover') || lower.includes('total') || lower.includes('%')) return;

      // Match by embedded service number digits first
      const digitsMatch = hdr.match(/\d{8,14}/);
      if (digitsMatch) {
        const found = consumerByService.get(digitsMatch[0].toLowerCase());
        if (found) {
          colConsumerMap.set(cIdx, found);
          return;
        }
      }

      const byName = consumerByName.get(lower);
      if (byName) {
        colConsumerMap.set(cIdx, byName);
        return;
      }

      // Fuzzy match existing consumer location
      for (const c of existingConsumers) {
        if (
          lower.includes(c.serviceNumber.slice(-5)) ||
          c.location.toLowerCase().includes(lower) ||
          lower.includes(c.location.toLowerCase())
        ) {
          colConsumerMap.set(cIdx, c);
          return;
        }
      }
    });

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !row[mIdx]) continue;
      const rawM = row[mIdx];
      const mStr = typeof rawM === 'number' && rawM > 30000 ? excelSerialToDateString(rawM) : String(rawM);
      if (mStr.toLowerCase().includes('total')) continue;
      const monthLabel = deriveFyMonthFromDate(mStr, fy);
      if (!monthLabel || !fyLabels.includes(monthLabel)) continue;

      colConsumerMap.forEach((consumer, cIdx) => {
        const amt = toCleanNumber(row[cIdx]);
        if (amt > 0) {
          updatedBills[monthLabel] = updatedBills[monthLabel] ?? {};
          updatedBills[monthLabel][consumer.id] = amt;
          importedCount++;
        }
      });
    }
  }

  return { updatedBills, newConsumers, importedCount };
}

export function downloadEbExcelTemplate(fy: string, consumers: EbConsumer[]) {
  const header = ['Service Number', 'Location / Unit', 'Plot No', 'Address', 'Month', 'Monthly EB Charges (INR)'];
  const defaultMonth = (FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'])[0];
  const dataRows = consumers.map((c) => [
    c.serviceNumber,
    c.location,
    c.plotNo,
    c.address,
    defaultMonth,
    0,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
  ws['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 28 }, { wch: 42 }, { wch: 10 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'EB Upload');
  XLSX.writeFile(wb, `EB_Consumption_Template_${fy.replace(/\s+/g, '_')}.xlsx`);
}

function resolveUnitId(raw: unknown, fallback: CanteenUnitId): CanteenUnitId {
  const s = String(raw ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return fallback;
  if (s.includes('jayam')) return 'jayam-1';
  if (s.includes('unit-2') || s.includes('unit 2') || s.includes('svj-2') || s.includes('svj 2') || s.includes('svj2')) {
    return 'svj-2';
  }
  if (s.includes('svj-1') || s.includes('svj 1') || s.includes('svj1') || s.includes('svj')) {
    return 'svj-1';
  }
  return fallback;
}

/**
 * Parses an Excel/CSV expense sheet OR Tally-style Canteen Ledger.
 * Supports ALL columns: Organization/Unit, Date, Use Case, Supplier Name, Particulars,
 * Voucher Type, Voucher No, Debit (Ignored), and Amount/Credit Amount.
 * Automatically ignores Debit (payments/TDS) and Opening Balance rows.
 */
export function parseCanteenCreditSpreadsheet(
  rows: unknown[][],
  fallbackUnitId: CanteenUnitId,
  fy: string
): { entries: CanteenCreditEntry[]; skippedDebits: number; skippedOpening: number } {
  const entries: CanteenCreditEntry[] = [];
  let skippedDebits = 0;
  let skippedOpening = 0;

  if (rows.length === 0) return { entries, skippedDebits, skippedOpening };

  const defaultMonth = (FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'])[0];

  // Locate header row supporting both full expense template & Tally credit sheets
  let headerIdx = -1;
  let unitCol = -1;
  let dateCol = -1;
  let useCaseCol = -1;
  let supplierCol = -1;
  let partCol = -1;
  let vTypeCol = -1;
  let vNoCol = -1;
  let creditCol = -1;
  let debitCol = -1;

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const lower = rows[i].map((c) => String(c ?? '').toLowerCase().trim());
    const amtIdx = lower.findIndex(
      (h) =>
        h.includes('credit') ||
        h === 'cr' ||
        h.includes('amount') ||
        h.includes('amt') ||
        h.includes('expense')
    );
    // Avoid matching debit column as amount
    const resolvedCreditCol =
      lower.findIndex((h) => h.includes('credit') || h === 'cr') !== -1
        ? lower.findIndex((h) => h.includes('credit') || h === 'cr')
        : amtIdx !== -1 && !lower[amtIdx].includes('debit')
          ? amtIdx
          : -1;

    if (
      resolvedCreditCol !== -1 ||
      lower.some((h) => h.includes('use case') || h.includes('supplier') || h.includes('particular'))
    ) {
      headerIdx = i;
      creditCol = resolvedCreditCol;
      debitCol = lower.findIndex((h) => h.includes('debit') || h === 'dr');
      unitCol = lower.findIndex(
        (h) => h.includes('organization') || h.includes('unit') || h.includes('branch') || h.includes('company')
      );
      dateCol = lower.findIndex((h) => h.includes('date') || h.includes('month'));
      useCaseCol = lower.findIndex(
        (h) =>
          h.includes('use case') ||
          h.includes('usecase') ||
          h.includes('category') ||
          h.includes('purpose') ||
          h.includes('item')
      );
      supplierCol = lower.findIndex(
        (h) => h.includes('supplier') || h.includes('vendor') || h.includes('party')
      );
      partCol = lower.findIndex(
        (h) => h.includes('particular') || h.includes('narration') || h.includes('desc') || h.includes('note')
      );
      vTypeCol = lower.findIndex((h) => h.includes('voucher type') || h.includes('vch type') || h === 'type');
      vNoCol = lower.findIndex((h) => h.includes('vch no') || h.includes('voucher no') || h.includes('vno'));
      // Fallback: if amount col still -1, pick last column matching number/rs/inr
      if (creditCol === -1) {
        creditCol = lower.findIndex((h) => !h.includes('debit') && (h.includes('inr') || h.includes('₹') || h.includes('rs')));
      }
      break;
    }
  }

  // Fallback for headerless Tally export or simple 2-4 col sheet
  if (headerIdx === -1) {
    const sample = rows.find((r) => r.length >= 2 && r.some((c) => String(c ?? '').trim() !== ''));
    if (sample && sample.length >= 7) {
      dateCol = 0;
      partCol = 2;
      vTypeCol = 3;
      vNoCol = 4;
      debitCol = 5;
      creditCol = 6;
    } else if (sample && sample.length >= 2) {
      dateCol = 0;
      creditCol = 1;
      vNoCol = sample.length >= 3 ? 2 : -1;
      partCol = sample.length >= 4 ? 3 : -1;
    }
  }

  const startRow = headerIdx === -1 ? 0 : headerIdx + 1;
  let lastValidDate = '';
  const now = Date.now();

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

    const rawDate = dateCol !== -1 ? row[dateCol] : '';
    const dateStr =
      typeof rawDate === 'number' && rawDate > 30000
        ? excelSerialToDateString(rawDate)
        : String(rawDate ?? '').trim();

    if (dateStr) lastValidDate = dateStr;
    const effectiveDate = dateStr || lastValidDate;

    const rawUseCase = useCaseCol !== -1 ? String(row[useCaseCol] ?? '').trim() : '';
    const rawSupplier = supplierCol !== -1 ? String(row[supplierCol] ?? '').trim() : '';
    const particulars = partCol !== -1 ? String(row[partCol] ?? '').trim() : '';
    const joined = row.map((c) => String(c ?? '').toLowerCase()).join(' ');

    if (joined.includes('opening balance')) {
      skippedOpening++;
      continue;
    }
    if (joined.includes('closing balance') || joined.includes('grand total')) {
      continue;
    }

    const creditVal = creditCol !== -1 ? toCleanNumber(row[creditCol]) : 0;
    const debitVal = debitCol !== -1 ? toCleanNumber(row[debitCol]) : 0;

    if (creditVal <= 0) {
      if (debitVal > 0) skippedDebits++;
      continue;
    }

    const month = (effectiveDate ? deriveFyMonthFromDate(effectiveDate, fy) : null) ?? defaultMonth;
    const rowUnitId = unitCol !== -1 ? resolveUnitId(row[unitCol], fallbackUnitId) : fallbackUnitId;
    const derivedUseCase =
      rawUseCase ||
      (/gas|lpg|cylinder/i.test(particulars)
        ? 'Gas Cylinder'
        : /tea|coffee|snack/i.test(particulars)
          ? 'Tea & Snacks'
          : /water/i.test(particulars)
            ? 'Drinking Water'
            : /grocer|rice|provision/i.test(particulars)
              ? 'Groceries'
              : 'Canteen Food');
    const derivedParticulars =
      particulars || (rawSupplier ? `${derivedUseCase} — ${rawSupplier}` : 'STAFF & WORKERS - WELFARE');

    entries.push({
      id: `cn-${rowUnitId}-${now}-${r}-${Math.random().toString(36).slice(2, 6)}`,
      unitId: rowUnitId,
      date: effectiveDate || month,
      month,
      useCase: derivedUseCase,
      supplierName: rawSupplier || undefined,
      particulars: derivedParticulars,
      voucherType: vTypeCol !== -1 ? String(row[vTypeCol] ?? '').trim() || 'Expense' : 'Expense',
      voucherNo: vNoCol !== -1 ? String(row[vNoCol] ?? '').trim() || '—' : '—',
      creditAmount: creditVal,
    });
  }

  return { entries, skippedDebits, skippedOpening };
}

export function downloadCanteenCreditTemplate(unitLabel: string, fy: string) {
  const defaultMonth = (FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'])[0];
  const header = [
    'Organization / Unit',
    'Date',
    'Use Case',
    'Supplier Name',
    'Particulars',
    'Voucher Type',
    'Voucher No',
    'Debit (Ignored)',
    'Amount (INR)',
  ];
  const sample = [
    ['SVJ-1', defaultMonth, 'Gas Cylinder', 'Bharat Gas Agency', 'Commercial LPG refill (Sample)', 'Expense', 'JV/01/26-27', 0, 2400],
    ['SVJ-1', defaultMonth, 'Canteen Food', 'Sri Annapurna Caterers', 'Staff & workers lunch (Sample)', 'Expense', 'JV/02/26-27', 0, 18500],
    ['Jayam-1', defaultMonth, 'Tea & Snacks', 'Murugan Tea Stall', 'Daily tea & snacks (Sample)', 'Expense', 'JV/03/26-27', 0, 3200],
    ['SVJ Unit-2', defaultMonth, 'Drinking Water', 'Aqua Pure Water', 'Water cans supply (Sample)', 'Expense', 'JV/04/26-27', 0, 1500],
  ];
  const ws = XLSX.utils.aoa_to_sheet([header, ...sample]);
  ws['!cols'] = [
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 24 },
    { wch: 30 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Expenses Upload');
  XLSX.writeFile(
    wb,
    `${unitLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_Expenses_Template_${fy.replace(/\s+/g, '_')}.xlsx`
  );
}

export function downloadSalaryExcelTemplate(orgLabel: string, fy: string, rows: MonthEntry[]) {
  const header = [
    'Month',
    'Monthly Turnover',
    'Staff Salary',
    'Bihari Salary',
    'Bengali Salary',
    'RSS Fabrication',
    'T.Salary (Manual)',
    'D.Salary',
  ];
  const dataRows = rows.map((r) => [
    r.month,
    r.turnover,
    r.staffSalary,
    r.bihariSalary,
    r.bengaliSalary,
    r.rssFabrication,
    r.tSalaryManual,
    r.dSalary,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Salary Ledger');
  XLSX.writeFile(
    wb,
    `${orgLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_Salary_Ledger_${fy.replace(/\s+/g, '_')}.xlsx`
  );
}

export function parseSalarySpreadsheet(rows: unknown[][], fy: string, prefix = ''): MonthEntry[] {
  const baseRows = createBlankFyRows(fy, prefix);
  const byMonth = new Map<string, MonthEntry>(
    baseRows.map((r) => [r.month.toLowerCase(), { ...r }])
  );

  // Detect header columns if present
  let headerIdx = -1;
  let monthCol = 0;
  let turnCol = -1;
  let staffCol = -1;
  let bihariCol = -1;
  let bengaliCol = -1;
  let rssCol = -1;
  let tSalCol = -1;
  let dSalCol = -1;

  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const lower = rows[i].map((c) => String(c ?? '').toLowerCase().trim());
    if (lower.some((h) => h.includes('month')) && lower.some((h) => h.includes('turnover') || h.includes('staff'))) {
      headerIdx = i;
      monthCol = Math.max(0, lower.findIndex((h) => h.includes('month')));
      turnCol = lower.findIndex((h) => h.includes('turnover') || h.includes('sales'));
      staffCol = lower.findIndex((h) => h.includes('staff') && !h.includes('%'));
      bihariCol = lower.findIndex((h) => h.includes('bihari') && !h.includes('%'));
      bengaliCol = lower.findIndex((h) => h.includes('bengali') && !h.includes('%'));
      rssCol = lower.findIndex((h) => h.includes('rss') && !h.includes('%'));
      tSalCol = lower.findIndex((h) => (h.includes('t.salary') || h.includes('t salary') || h.includes('total salary')) && !h.includes('%'));
      dSalCol = lower.findIndex((h) => (h.includes('d.salary') || h.includes('d salary') || h.includes('director')) && !h.includes('%'));
      break;
    }
  }

  const startRow = headerIdx === -1 ? 0 : headerIdx + 1;

  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 2) continue;
    const rawM = row[monthCol];
    const mStr = typeof rawM === 'number' && rawM > 30000 ? excelSerialToDateString(rawM) : String(rawM ?? '').trim();
    const monthLabel = deriveFyMonthFromDate(mStr, fy);
    if (!monthLabel) continue;
    const match = byMonth.get(monthLabel.toLowerCase());
    if (!match) continue;

    if (headerIdx !== -1 && (turnCol !== -1 || staffCol !== -1)) {
      if (turnCol !== -1) match.turnover = toCleanNumber(row[turnCol]);
      if (staffCol !== -1) match.staffSalary = toCleanNumber(row[staffCol]);
      if (bihariCol !== -1) match.bihariSalary = toCleanNumber(row[bihariCol]);
      if (bengaliCol !== -1) match.bengaliSalary = toCleanNumber(row[bengaliCol]);
      if (rssCol !== -1) match.rssFabrication = toCleanNumber(row[rssCol]);
      match.tSalaryManual =
        tSalCol !== -1
          ? toCleanNumber(row[tSalCol])
          : match.staffSalary + match.bihariSalary + match.bengaliSalary + match.rssFabrication;
      if (dSalCol !== -1) match.dSalary = toCleanNumber(row[dSalCol]);
    } else if (row.length >= 13) {
      match.turnover = toCleanNumber(row[1]);
      match.staffSalary = toCleanNumber(row[2]);
      match.bihariSalary = toCleanNumber(row[4]);
      match.bengaliSalary = toCleanNumber(row[6]);
      match.rssFabrication = toCleanNumber(row[8]);
      match.tSalaryManual = toCleanNumber(row[10]);
      match.dSalary = toCleanNumber(row[12]);
    } else if (row.length >= 6) {
      match.turnover = toCleanNumber(row[1]);
      match.staffSalary = toCleanNumber(row[2]);
      match.bihariSalary = toCleanNumber(row[3]);
      match.bengaliSalary = toCleanNumber(row[4]);
      match.rssFabrication = toCleanNumber(row[5]);
      match.tSalaryManual =
        row.length >= 8
          ? toCleanNumber(row[6])
          : match.staffSalary + match.bihariSalary + match.bengaliSalary + match.rssFabrication;
      match.dSalary = row.length >= 8 ? toCleanNumber(row[7]) : toCleanNumber(row[6]);
    }
  }
  return baseRows.map((r) => byMonth.get(r.month.toLowerCase()) ?? r);
}
