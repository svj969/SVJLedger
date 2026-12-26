import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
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

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PositionedToken {
  text: string;
  x: number;
  y: number;
  width: number;
}

function cleanNum(raw: string | undefined): number {
  if (!raw) return 0;
  const stripped = raw.replace(/[₹,\s"']/g, '').trim();
  const n = Number(stripped);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Extracts positioned table rows from a text-based PDF file directly in the browser.
 * Clusters tokens by Y-coordinate into horizontal lines and groups nearby tokens into cells.
 */
export async function extractPdfTableData(file: File): Promise<{
  rows: string[][];
  lines: string[];
  pageCount: number;
}> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const allRows: string[][] = [];
  const allLines: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    const tokens: PositionedToken[] = [];
    for (const item of content.items) {
      if ('str' in item && item.str.trim()) {
        const transform = item.transform as number[];
        tokens.push({
          text: item.str.trim(),
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
          width: item.width ?? 0,
        });
      }
    }

    // Group tokens into horizontal lines (Y descending in PDF coordinate space)
    tokens.sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));

    const lineGroups: PositionedToken[][] = [];
    for (const tok of tokens) {
      const lastGroup = lineGroups[lineGroups.length - 1];
      if (!lastGroup || Math.abs(lastGroup[0].y - tok.y) > 4.5) {
        lineGroups.push([tok]);
      } else {
        lastGroup.push(tok);
      }
    }

    for (const group of lineGroups) {
      group.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      let currentText = '';
      let prevRight = -1;

      for (const tok of group) {
        const gap = prevRight >= 0 ? tok.x - prevRight : 0;
        if (!currentText) {
          currentText = tok.text;
        } else if (gap > 10) {
          cells.push(currentText.trim());
          currentText = tok.text;
        } else {
          currentText = `${currentText} ${tok.text}`;
        }
        prevRight = tok.x + tok.width;
      }
      if (currentText.trim()) cells.push(currentText.trim());

      if (cells.length > 0) {
        allRows.push(cells);
        allLines.push(cells.join('  '));
      }
    }
  }

  return { rows: allRows, lines: allLines, pageCount: pdf.numPages };
}

/**
 * Parses Tally-style or tabular Canteen Ledger PDF lines into credit-only expense vouchers.
 * Automatically excludes Opening Balance, Debit payments, TDS deductions, and Grand Totals.
 */
export function parseCanteenPdfLines(
  lines: string[],
  rows: string[][],
  unitId: CanteenUnitId,
  fy: string
): { entries: CanteenCreditEntry[]; skippedDebits: number; skippedOpening: number } {
  const entries: CanteenCreditEntry[] = [];
  let skippedDebits = 0;
  let skippedOpening = 0;
  let lastDate = '';

  const dateRegex = /\b(\d{1,2}[-/\s](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-/\s]?\d{2,4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/i;
  const vchRegex = /\b([A-Z]{1,4}\/\d+\/[\d-]+)\b/i;
  const moneyRegex = /₹?\s?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})|\b\d{4,}(?:\.\d{1,2})?\b/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const cells = rows[i] ?? [];
    if (!line) continue;
    const lower = line.toLowerCase();

    if (lower.includes('opening balance')) {
      skippedOpening++;
      continue;
    }
    if (
      lower.includes('closing balance') ||
      lower.includes('grand total') ||
      lower.includes('brought forward') ||
      lower.includes('carried forward')
    ) {
      continue;
    }

    const dm = line.match(dateRegex);
    if (dm) lastDate = dm[1];

    // Skip payment / TDS / bank debit rows explicitly
    if (
      lower.includes('payment') ||
      lower.includes('tds-') ||
      lower.includes('tds ') ||
      lower.includes('indusind') ||
      lower.includes('hdfc') ||
      lower.includes('icici') ||
      lower.includes('bank')
    ) {
      const m = line.match(moneyRegex);
      if (m && m.length > 0) skippedDebits++;
      continue;
    }

    // Look for credit journal lines (e.g. "By STAFF & WORKERS - WELFARE Journal JV/21/26-27 93,660.00")
    const isCreditLine =
      lower.includes('by ') ||
      lower.includes('welfare') ||
      lower.includes('canteen') ||
      lower.includes('journal') ||
      lower.includes('cr');

    if (!isCreditLine) continue;

    // Extract candidate monetary amounts from the trailing cells or full line
    const trailingAmounts = line.match(moneyRegex) ?? [];
    if (trailingAmounts.length === 0) continue;

    // Filter out numbers that are part of voucher numbers or dates (e.g. 26-27)
    const vchMatch = line.match(vchRegex);
    const amountCandidates = trailingAmounts
      .map((raw) => ({ raw, val: cleanNum(raw) }))
      .filter((a) => a.val >= 100);

    if (amountCandidates.length === 0) continue;

    const amount = amountCandidates[amountCandidates.length - 1].val;
    const month = deriveFyMonthFromDate(lastDate, fy);
    if (!month) continue;

    const particularsCell =
      cells.find((c) => /welfare|canteen|staff|worker/i.test(c)) ??
      'STAFF & WORKERS - WELFARE';

    entries.push({
      id: `cn-pdf-${unitId}-${Date.now()}-${i}`,
      unitId,
      date: lastDate || month,
      month,
      particulars: particularsCell.replace(/^(by|to)\s+/i, '').trim(),
      voucherType: lower.includes('journal') ? 'Journal' : 'Voucher',
      voucherNo: vchMatch ? vchMatch[1] : '—',
      creditAmount: amount,
    });
  }

  return { entries, skippedDebits, skippedOpening };
}

/**
 * Parses EB Consumption PDF report lines into service consumers and monthly bills.
 * Matches existing consumers by 9-14 digit Service Number or creates new consumers automatically.
 */
export function parseEbPdfLines(
  lines: string[],
  rows: string[][],
  fy: string,
  existingConsumers: EbConsumer[],
  defaultMonth: string
): {
  updatedBills: Record<string, Record<string, number>>;
  newConsumers: EbConsumer[];
  importedCount: number;
} {
  const consumerByService = new Map<string, EbConsumer>(
    existingConsumers.map((c) => [c.serviceNumber.replace(/\s+/g, '').toLowerCase(), c])
  );
  const updatedBills: Record<string, Record<string, number>> = {};
  const newConsumers: EbConsumer[] = [];
  let importedCount = 0;

  const serviceRegex = /\b(\d{9,14})\b/;
  const monthRegex = /\b(Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Jan|Feb|Mar)[-\s]?\d{2,4}\b/i;
  const amountRegex = /₹?\s?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{3,7}(?:\.\d{1,2})?\b/g;

  // Detect document-level month header if individual rows omit month
  let docMonth = defaultMonth;
  for (const line of lines.slice(0, 12)) {
    const mm = line.match(monthRegex);
    if (mm) {
      const derived = deriveFyMonthFromDate(mm[0], fy);
      if (derived) {
        docMonth = derived;
        break;
      }
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const cells = rows[i] ?? [];
    if (!line || line.toLowerCase().includes('grand total')) continue;

    const svcMatch = line.match(serviceRegex);
    if (!svcMatch) continue;

    const rawService = svcMatch[1];
    const norm = rawService.toLowerCase();
    let consumer = consumerByService.get(norm);

    if (!consumer) {
      const textParts = cells.filter(
        (c) => !c.includes(rawService) && !/^\d{1,3}$/.test(c) && !/^₹?[\d,.\s]+$/.test(c)
      );
      consumer = {
        id: `eb-pdf-${Date.now()}-${i}`,
        serviceNumber: rawService,
        location: textParts[0] || `Service ${rawService}`,
        plotNo: textParts.find((p) => /plot|p\.no|s\.no|sf\s?no|sur/i.test(p)) || textParts[1] || '—',
        address: textParts.find((p) => /avadi|nagar|estate|vellanur|kattur/i.test(p)) || textParts[2] || '—',
      };
      consumerByService.set(norm, consumer);
      newConsumers.push(consumer);
    }

    // Check for row-specific month
    const rowMonthMatch = line.match(monthRegex);
    const targetMonth = rowMonthMatch
      ? deriveFyMonthFromDate(rowMonthMatch[0], fy) ?? docMonth
      : docMonth;

    // Extract bill amount (exclude the service number itself!)
    const strippedLine = line.replace(rawService, ' ');
    const amtMatches = strippedLine.match(amountRegex) ?? [];
    const candidateVals = amtMatches
      .map((raw) => cleanNum(raw))
      .filter((v) => v >= 50 && v < 10_000_000);

    if (candidateVals.length > 0) {
      const amount = candidateVals[candidateVals.length - 1];
      updatedBills[targetMonth] = updatedBills[targetMonth] ?? {};
      updatedBills[targetMonth][consumer.id] = amount;
      importedCount++;
    }
  }

  return { updatedBills, newConsumers, importedCount };
}

/**
 * Parses Salary vs Sales PDF rows into MonthEntry rows.
 */
export function parseSalaryPdfLines(
  lines: string[],
  fy: string,
  prefix = ''
): { entries: MonthEntry[]; matchedMonths: number } {
  const baseRows = createBlankFyRows(fy, prefix);
  const byMonth = new Map<string, MonthEntry>(baseRows.map((r) => [r.month.toLowerCase(), { ...r }]));
  const fyLabels = FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'];
  let matchedMonths = 0;

  const amountRegex = /\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{4,}(?:\.\d{1,2})?\b/g;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.toLowerCase().includes('total')) continue;

    const firstToken = trimmed.split(/\s+/)[0] ?? '';
    const derived = deriveFyMonthFromDate(firstToken, fy);
    if (!derived || !fyLabels.includes(derived)) continue;

    const match = byMonth.get(derived.toLowerCase());
    if (!match) continue;

    const nums = (trimmed.match(amountRegex) ?? [])
      .map((r) => cleanNum(r))
      .filter((v) => v > 0);

    if (nums.length >= 2) {
      match.turnover = nums[0] ?? 0;
      match.staffSalary = nums[1] ?? 0;
      match.bihariSalary = nums[2] ?? 0;
      match.bengaliSalary = nums[3] ?? 0;
      match.rssFabrication = nums[4] ?? 0;
      match.tSalaryManual =
        nums.length >= 6
          ? nums[5]
          : match.staffSalary + match.bihariSalary + match.bengaliSalary + match.rssFabrication;
      match.dSalary = nums[6] ?? 0;
      matchedMonths++;
    }
  }

  return {
    entries: baseRows.map((r) => byMonth.get(r.month.toLowerCase()) ?? r),
    matchedMonths,
  };
}
