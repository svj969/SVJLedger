import {
  Building2,
  Calendar,
  Clock,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Store,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdminContact,
  CanteenCreditEntry,
  CanteenOpeningBalances,
  CanteenUnitId,
  ComputedMonthRow,
  CustomOrganizationUnit,
  OrgScope,
  ThresholdSettings,
} from '../types/salary';
import { ADMIN_CATEGORIES } from '../utils/adminExcel';
import {
  downloadCanteenCreditTemplate,
  parseCanteenCreditSpreadsheet,
  readSpreadsheetRows,
} from '../utils/excel';
import { extractPdfTableData, parseCanteenPdfLines } from '../utils/pdf';
import {
  calcSafePct,
  CANTEEN_UNITS,
  deriveFyMonthFromDate,
  exportCanteenToCsv,
  formatCompactINR,
  formatINR,
  formatPct,
} from '../utils/formatters';
import { InlineAddOptionButton } from './InlineAddOption';

interface CanteenExpensesPanelProps {
  orgScope: OrgScope;
  orgLabel: string;
  fy: string;
  rows: ComputedMonthRow[];
  entries: CanteenCreditEntry[];
  openingBalances: CanteenOpeningBalances;
  settings: ThresholdSettings;
  adminContacts?: AdminContact[];
  customOrganizations?: CustomOrganizationUnit[];
  customUseCasesByCategory?: Record<string, string[]>;
  onAddOrganization?: (label: string) => string;
  onAddUseCase?: (categoryId: string, useCase: string) => void;
  onAddSupplierContact?: (name: string, useCase: string) => void;
  onAddEntry: (entry: Omit<CanteenCreditEntry, 'id'>) => void;
  onAddManyEntries: (entries: Array<Omit<CanteenCreditEntry, 'id'>>) => void;
  onUpdateEntry: (
    entryId: string,
    prevUnitId: CanteenUnitId,
    updated: Omit<CanteenCreditEntry, 'id'>
  ) => void;
  onDeleteEntry: (entryId: string, unitId: CanteenUnitId) => void;
  onBulkImportEntries: (
    unitId: CanteenUnitId,
    newEntries: CanteenCreditEntry[],
    replaceExisting: boolean
  ) => void;
  onNotify: (msg: string) => void;
}

type GroupByMode = 'supplier' | 'useCase' | 'unit';

interface BatchRowDraft {
  key: string;
  unitId: CanteenUnitId;
  useCase: string;
  supplierName: string;
  date: string;
  voucherNo: string;
  creditAmount: string;
}

const DEFAULT_USE_CASES = [
  'Gas Cylinder',
  'Canteen Food',
  'Tea & Snacks',
  'Groceries',
  'Vegetables & Fruits',
  'Milk & Dairy',
  'Drinking Water',
  'Kitchen Maintenance',
  'Packaging & Supplies',
  'Welfare Allowance',
];

// Matches Image 2 donut palette (steel teal -> slate blue -> cool gray -> blush -> coral)
const DONUT_PALETTE = [
  '#1b6d8f',
  '#4c809e',
  '#7c9cb3',
  '#aebac6',
  '#d8d8d8',
  '#dfc0af',
  '#de8b6f',
  '#d95f49',
  '#b84b39',
  '#8f3a2e',
];

const BAR_COLOR = '#d95f49';
const BAR_HOVER_COLOR = '#b94430';

function getUseCase(e: CanteenCreditEntry): string {
  const raw = (e.useCase || '').trim();
  if (raw) return raw;
  const part = (e.particulars || '').toLowerCase();
  if (part.includes('gas') || part.includes('lpg') || part.includes('cylinder')) return 'Gas Cylinder';
  if (part.includes('tea') || part.includes('coffee') || part.includes('snack')) return 'Tea & Snacks';
  if (part.includes('water')) return 'Drinking Water';
  if (part.includes('grocer') || part.includes('provision') || part.includes('rice')) return 'Groceries';
  return 'Canteen Food';
}

function getSupplier(e: CanteenCreditEntry): string {
  const raw = (e.supplierName || '').trim();
  if (raw) return raw;
  const part = (e.particulars || '').trim();
  if (part && part.toUpperCase() !== 'STAFF & WORKERS - WELFARE') return part;
  return 'Unspecified Supplier';
}

function createBatchRow(defaultUnit: CanteenUnitId, defaultDate: string): BatchRowDraft {
  return {
    key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    unitId: defaultUnit,
    useCase: '',
    supplierName: '',
    date: defaultDate,
    voucherNo: '',
    creditAmount: '',
  };
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const clampedEnd = endAngle - startAngle >= 360 ? startAngle + 359.99 : endAngle;
  const outerStart = polarToCartesian(cx, cy, outerR, clampedEnd);
  const outerEnd = polarToCartesian(cx, cy, outerR, startAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, clampedEnd);
  const innerEnd = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = clampedEnd - startAngle <= 180 ? '0' : '1';
  return [
    'M', outerStart.x, outerStart.y,
    'A', outerR, outerR, 0, largeArc, 0, outerEnd.x, outerEnd.y,
    'L', innerEnd.x, innerEnd.y,
    'A', innerR, innerR, 0, largeArc, 1, innerStart.x, innerStart.y,
    'Z',
  ].join(' ');
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 145;
}

export function CanteenExpensesPanel({
  orgScope,
  orgLabel,
  fy,
  rows,
  entries,
  openingBalances,
  settings,
  adminContacts = [],
  customOrganizations = [],
  customUseCasesByCategory = {},
  onAddOrganization,
  onAddUseCase,
  onAddSupplierContact,
  onAddManyEntries,
  onUpdateEntry,
  onDeleteEntry,
  onBulkImportEntries,
  onNotify,
}: CanteenExpensesPanelProps) {
  const getUnitShortLabel = (unitId: CanteenUnitId): string => {
    return (
      CANTEEN_UNITS[unitId]?.shortLabel ??
      customOrganizations.find((o) => o.id === unitId)?.shortLabel ??
      unitId
    );
  };
  const getUnitLabel = (unitId: CanteenUnitId): string => {
    return (
      CANTEEN_UNITS[unitId]?.label ??
      customOrganizations.find((o) => o.id === unitId)?.label ??
      unitId
    );
  };

  const availableUnits = useMemo<CanteenUnitId[]>(() => {
    const base: CanteenUnitId[] =
      orgScope === 'jayam'
        ? ['jayam-1']
        : orgScope === 'svj'
          ? ['svj-1', 'svj-2']
          : ['jayam-1', 'svj-1', 'svj-2'];
    const customIds = customOrganizations
      .filter((o) => orgScope === 'group' || o.branchId === orgScope)
      .map((o) => o.id);
    return Array.from(new Set([...base, ...customIds]));
  }, [orgScope, customOrganizations]);

  const [selectedUnit, setSelectedUnit] = useState<'all' | CanteenUnitId>('all');
  const [selectedUseCase, setSelectedUseCase] = useState<string>('all');
  const [selectedSupplier, setSelectedSupplier] = useState<string>('all');
  const [groupBy, setGroupBy] = useState<GroupByMode>('supplier');
  const [subTab, setSubTab] = useState<'vouchers' | 'monthly'>('vouchers');
  const [hoveredGroupKey, setHoveredGroupKey] = useState<string | null>(null);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CanteenCreditEntry | null>(null);
  const [editDraft, setEditDraft] = useState<{
    unitId: CanteenUnitId;
    useCase: string;
    supplierName: string;
    date: string;
    particulars: string;
    voucherType: string;
    voucherNo: string;
    creditAmount: string;
  } | null>(null);

  const [uploadTargetUnit, setUploadTargetUnit] = useState<CanteenUnitId>(
    orgScope === 'jayam' ? 'jayam-1' : 'svj-1'
  );
  const [replaceOnUpload, setReplaceOnUpload] = useState(false);

  const defaultMonthLabel = rows[0]?.month ?? 'Apr-26';
  const [batchRows, setBatchRows] = useState<BatchRowDraft[]>(() => [
    createBatchRow(orgScope === 'jayam' ? 'jayam-1' : 'svj-1', defaultMonthLabel),
  ]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedUnit !== 'all' && !availableUnits.includes(selectedUnit)) {
      setSelectedUnit('all');
    }
    const defaultUnit = orgScope === 'jayam' ? 'jayam-1' : 'svj-1';
    setUploadTargetUnit(defaultUnit);
  }, [orgScope, availableUnits, selectedUnit]);

  const scopedEntries = useMemo(
    () => entries.filter((e) => availableUnits.includes(e.unitId)),
    [entries, availableUnits]
  );

  // Sync suppliers & their itemsSupplied from Admin & Suppliers directory
  const adminCategoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    ADMIN_CATEGORIES.forEach((cat) => {
      map.set(cat.id, cat.label);
    });
    return map;
  }, []);

  const syncedAdminSuppliers = useMemo(() => {
    const branchMatched = adminContacts.filter(
      (c) => orgScope === 'group' || c.branch === 'group' || c.branch === orgScope
    );
    return branchMatched.length > 0 ? branchMatched : adminContacts;
  }, [adminContacts, orgScope]);

  const adminUseCases = useMemo(() => {
    const set = new Set<string>();
    syncedAdminSuppliers.forEach((c) => {
      (c.itemsSupplied || '')
        .split(/[,;/|\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((token) => set.add(token));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [syncedAdminSuppliers]);

  // Dynamic suggestion & filter lists built from entries + Admin & Suppliers
  const allUseCases = useMemo(() => {
    const set = new Set<string>();
    scopedEntries.forEach((e) => set.add(getUseCase(e)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedEntries]);

  const useCaseSuggestions = useMemo(() => {
    const customWelfare = customUseCasesByCategory.welfare ?? [];
    return Array.from(new Set([...customWelfare, ...adminUseCases, ...allUseCases, ...DEFAULT_USE_CASES]));
  }, [customUseCasesByCategory, adminUseCases, allUseCases]);

  const allSuppliers = useMemo(() => {
    const set = new Set<string>();
    scopedEntries.forEach((e) => {
      const sup = getSupplier(e);
      if (sup && sup !== 'Unspecified Supplier') set.add(sup);
    });
    syncedAdminSuppliers.forEach((c) => {
      const name = (c.name || '').trim();
      if (name) set.add(name);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedEntries, syncedAdminSuppliers]);

  const getSupplierOptionsForUseCase = (useCaseInput: string) => {
    const q = useCaseInput.trim().toLowerCase();
    const matchingSet = new Set<string>();
    const adminNames = new Set<string>();
    const adminMeta = new Map<string, string>();

    syncedAdminSuppliers.forEach((c) => {
      const name = (c.name || '').trim();
      if (!name) return;
      adminNames.add(name);
      const items = (c.itemsSupplied || '').trim();
      const catLabel = adminCategoryLabelMap.get(c.category) || c.category;
      adminMeta.set(name, items || catLabel);

      if (q) {
        const hay = `${name} ${items} ${c.notes || ''} ${catLabel}`.toLowerCase();
        const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
        const isMatch =
          hay.includes(q) || tokens.some((t) => hay.includes(t));
        if (isMatch) {
          matchingSet.add(name);
        }
      }
    });

    // Also include existing expense suppliers logged for a matching use case
    if (q) {
      scopedEntries.forEach((e) => {
        const uc = getUseCase(e).toLowerCase();
        const sup = getSupplier(e);
        if (sup && sup !== 'Unspecified Supplier' && (uc.includes(q) || q.includes(uc))) {
          matchingSet.add(sup);
        }
      });
    }

    const matching = Array.from(matchingSet).sort((a, b) => a.localeCompare(b));
    const others = allSuppliers
      .filter((s) => !matchingSet.has(s))
      .sort((a, b) => a.localeCompare(b));

    return { matching, others, adminNames, adminMeta };
  };

  const getFirstUseCaseForSupplier = (supplierName: string): string => {
    const q = supplierName.trim().toLowerCase();
    const hit = syncedAdminSuppliers.find((c) => (c.name || '').trim().toLowerCase() === q);
    if (!hit) return '';
    const firstItem = (hit.itemsSupplied || '')
      .split(/[,;/|\n]+/)
      .map((s) => s.trim())
      .find(Boolean);
    return firstItem || adminCategoryLabelMap.get(hit.category) || '';
  };

  const filteredEntries = useMemo(() => {
    return scopedEntries.filter((e) => {
      if (selectedUnit !== 'all' && e.unitId !== selectedUnit) return false;
      if (selectedUseCase !== 'all' && getUseCase(e) !== selectedUseCase) return false;
      if (selectedSupplier !== 'all' && getSupplier(e) !== selectedSupplier) return false;
      return true;
    });
  }, [scopedEntries, selectedUnit, selectedUseCase, selectedSupplier]);

  const hasActiveFilter =
    selectedUnit !== 'all' || selectedUseCase !== 'all' || selectedSupplier !== 'all';

  const totalCredit = filteredEntries.reduce((s, e) => s + e.creditAmount, 0);
  const svj1Total = scopedEntries
    .filter((e) => e.unitId === 'svj-1')
    .reduce((s, e) => s + e.creditAmount, 0);
  const svj2Total = scopedEntries
    .filter((e) => e.unitId === 'svj-2')
    .reduce((s, e) => s + e.creditAmount, 0);
  const jayam1Total = scopedEntries
    .filter((e) => e.unitId === 'jayam-1')
    .reduce((s, e) => s + e.creditAmount, 0);

  const visibleOpeningBalance =
    selectedUnit === 'all'
      ? availableUnits.reduce((s, u) => s + (openingBalances[u] ?? 0), 0)
      : openingBalances[selectedUnit] ?? 0;

  const grandTurnover = rows.reduce((s, r) => s + r.turnover, 0);
  const canteenPctOfTurnover = calcSafePct(totalCredit, grandTurnover);

  const monthlySummary = useMemo(() => {
    return rows.map((row) => {
      const monthEntries = filteredEntries.filter((e) => e.month === row.month);
      const svj1 = monthEntries
        .filter((e) => e.unitId === 'svj-1')
        .reduce((s, e) => s + e.creditAmount, 0);
      const svj2 = monthEntries
        .filter((e) => e.unitId === 'svj-2')
        .reduce((s, e) => s + e.creditAmount, 0);
      const jayam1 = monthEntries
        .filter((e) => e.unitId === 'jayam-1')
        .reduce((s, e) => s + e.creditAmount, 0);
      const total = monthEntries.reduce((s, e) => s + e.creditAmount, 0);
      return {
        month: row.month,
        short: row.month.split('-')[0],
        turnover: row.turnover,
        svj1,
        svj2,
        jayam1,
        total,
        count: monthEntries.length,
        pct: calcSafePct(total, row.turnover),
      };
    });
  }, [rows, filteredEntries]);

  const activeMonths = monthlySummary.filter((m) => m.total > 0);
  const monthlyAvg = activeMonths.length > 0 ? totalCredit / activeMonths.length : 0;
  const maxMonthlyCredit = Math.max(1, ...monthlySummary.map((m) => m.total));

  const filteredUseCaseCount = useMemo(
    () => new Set(filteredEntries.map((e) => getUseCase(e))).size,
    [filteredEntries]
  );
  const filteredSupplierCount = useMemo(
    () => new Set(filteredEntries.map((e) => getSupplier(e))).size,
    [filteredEntries]
  );

  // Segregated aggregation for Horizontal Bar + Donut Chart (Image 2 style)
  const groupedData = useMemo(() => {
    const map = new Map<string, { key: string; label: string; total: number; count: number }>();
    filteredEntries.forEach((e) => {
      let key: string;
      let label: string;
      if (groupBy === 'supplier') {
        key = getSupplier(e);
        label = key;
      } else if (groupBy === 'useCase') {
        key = getUseCase(e);
        label = key;
      } else {
        key = e.unitId;
        label = CANTEEN_UNITS[e.unitId]?.shortLabel ?? e.unitId;
      }
      const existing = map.get(key);
      if (existing) {
        existing.total += e.creditAmount;
        existing.count += 1;
      } else {
        map.set(key, { key, label, total: e.creditAmount, count: 1 });
      }
    });

    const sorted = Array.from(map.values()).sort((a, b) => b.total - a.total);
    const top = sorted.slice(0, 10);
    const sumAll = sorted.reduce((s, item) => s + item.total, 0);
    return top.map((item, idx) => ({
      ...item,
      color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
      pct: sumAll > 0 ? (item.total / sumAll) * 100 : 0,
    }));
  }, [filteredEntries, groupBy]);

  const groupedTotal = useMemo(
    () => groupedData.reduce((s, g) => s + g.total, 0),
    [groupedData]
  );
  const maxBarValue = useMemo(() => {
    const raw = Math.max(1, ...groupedData.map((g) => g.total));
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const normalized = raw / mag;
    if (normalized <= 1) return mag;
    if (normalized <= 2) return 2 * mag;
    if (normalized <= 4) return 4 * mag;
    if (normalized <= 5) return 5 * mag;
    if (normalized <= 8) return 8 * mag;
    return 10 * mag;
  }, [groupedData]);

  // Cross-filter handler when clicking bar / donut / legend
  const handleGroupClick = (itemKey: string) => {
    if (groupBy === 'supplier') {
      setSelectedSupplier((prev) => (prev === itemKey ? 'all' : itemKey));
    } else if (groupBy === 'useCase') {
      setSelectedUseCase((prev) => (prev === itemKey ? 'all' : itemKey));
    } else {
      const uid = itemKey as CanteenUnitId;
      setSelectedUnit((prev) => (prev === uid ? 'all' : uid));
    }
  };

  // Donut slice geometry
  const donutSlices = useMemo(() => {
    const sum = Math.max(0.0001, groupedTotal);
    let angle = 0;
    return groupedData.map((item) => {
      const sweep = (item.total / sum) * 360;
      const startAngle = angle;
      const endAngle = angle + sweep;
      const midAngle = startAngle + sweep / 2;
      angle = endAngle;
      return {
        ...item,
        startAngle,
        endAngle,
        midAngle,
        labelPos: polarToCartesian(130, 130, 82, midAngle),
        path: describeDonutArc(130, 130, 114, 52, startAngle, endAngle),
      };
    });
  }, [groupedData, groupedTotal]);

  const hoveredItem = useMemo(
    () => (hoveredGroupKey ? groupedData.find((g) => g.key === hoveredGroupKey) ?? null : null),
    [hoveredGroupKey, groupedData]
  );

  // Batch Modal actions
  const openAddModal = () => {
    const defaultUnit =
      selectedUnit === 'all' ? (orgScope === 'jayam' ? 'jayam-1' : 'svj-1') : selectedUnit;
    setBatchRows([createBatchRow(defaultUnit, defaultMonthLabel)]);
    setAddModalOpen(true);
  };

  const addAnotherRow = () => {
    const lastUnit = batchRows[batchRows.length - 1]?.unitId ?? (orgScope === 'jayam' ? 'jayam-1' : 'svj-1');
    const lastDate = batchRows[batchRows.length - 1]?.date ?? defaultMonthLabel;
    setBatchRows((prev) => [...prev, createBatchRow(lastUnit, lastDate)]);
  };

  const updateBatchRow = (key: string, patch: Partial<BatchRowDraft>) => {
    setBatchRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const removeBatchRow = (key: string) => {
    setBatchRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const batchTotal = useMemo(() => {
    return batchRows.reduce((sum, r) => {
      const val = Number(r.creditAmount.replace(/,/g, '').trim());
      return sum + (Number.isFinite(val) && val > 0 ? val : 0);
    }, 0);
  }, [batchRows]);

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const toAdd: Array<Omit<CanteenCreditEntry, 'id'>> = [];

    for (const r of batchRows) {
      const amount = Number(r.creditAmount.replace(/,/g, '').trim());
      if (!Number.isFinite(amount) || amount <= 0) {
        onNotify('Enter a valid expense amount greater than zero for every row.');
        return;
      }
      const useCase = r.useCase.trim() || 'Canteen Food';
      const supplierName = r.supplierName.trim() || 'Unspecified Supplier';
      const rawDate = r.date.trim() || defaultMonthLabel;
      const derivedMonth = deriveFyMonthFromDate(rawDate, fy) ?? defaultMonthLabel;

      toAdd.push({
        unitId: r.unitId,
        date: rawDate,
        month: derivedMonth,
        useCase,
        supplierName,
        particulars: `${useCase} — ${supplierName}`,
        voucherType: 'Expense',
        voucherNo: r.voucherNo.trim() || '—',
        creditAmount: amount,
      });
    }

    onAddManyEntries(toAdd);
    onNotify(
      `Saved ${toAdd.length} expense ${toAdd.length === 1 ? 'entry' : 'entries'} (${formatINR(
        batchTotal,
        true
      )}). Graphs updated.`
    );
    setAddModalOpen(false);
  };

  const openEditModal = (entry: CanteenCreditEntry) => {
    setEditingEntry(entry);
    const rawSupplier = (entry.supplierName || '').trim();
    const resolvedSupplier = rawSupplier === 'Unspecified Supplier' ? '' : rawSupplier;
    setEditDraft({
      unitId: entry.unitId,
      useCase: getUseCase(entry),
      supplierName: resolvedSupplier,
      date: entry.date,
      particulars: entry.particulars,
      voucherType: entry.voucherType,
      voucherNo: entry.voucherNo,
      creditAmount: String(entry.creditAmount),
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry || !editDraft) return;
    const amount = Number(editDraft.creditAmount.replace(/,/g, '').trim());
    if (!Number.isFinite(amount) || amount <= 0) {
      onNotify('Enter a valid amount greater than zero.');
      return;
    }
    const useCase = editDraft.useCase.trim() || 'Canteen Food';
    const supplierName = editDraft.supplierName.trim() || 'Unspecified Supplier';
    const rawDate = editDraft.date.trim() || defaultMonthLabel;
    const derivedMonth = deriveFyMonthFromDate(rawDate, fy) ?? editingEntry.month;

    onUpdateEntry(editingEntry.id, editingEntry.unitId, {
      unitId: editDraft.unitId,
      useCase,
      supplierName,
      date: rawDate,
      month: derivedMonth,
      particulars: editDraft.particulars.trim() || `${useCase} — ${supplierName}`,
      voucherType: editDraft.voucherType.trim() || 'Journal',
      voucherNo: editDraft.voucherNo.trim() || '—',
      creditAmount: amount,
    });
    onNotify(`Updated ${useCase} (${supplierName}).`);
    setEditingEntry(null);
    setEditDraft(null);
  };

  const triggerUploadForUnit = (unitId: CanteenUnitId, replace = false) => {
    setUploadTargetUnit(unitId);
    setReplaceOnUpload(replace);
    window.setTimeout(() => fileInputRef.current?.click(), 0);
  };

  const handleSpreadsheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      let parsed: CanteenCreditEntry[] = [];
      let skippedDebits = 0;
      let skippedOpening = 0;

      if (lower.endsWith('.pdf')) {
        const { rows: pdfRows, lines } = await extractPdfTableData(file);
        const res = parseCanteenPdfLines(lines, pdfRows, uploadTargetUnit, fy);
        parsed = res.entries;
        skippedDebits = res.skippedDebits;
        skippedOpening = res.skippedOpening;
      } else {
        const sheetRows = await readSpreadsheetRows(file);
        const res = parseCanteenCreditSpreadsheet(sheetRows, uploadTargetUnit, fy);
        parsed = res.entries;
        skippedDebits = res.skippedDebits;
        skippedOpening = res.skippedOpening;
      }

      if (parsed.length === 0) {
        onNotify(
          `No credit expense vouchers found in ${file.name}. Ensure the Excel/CSV/PDF contains selectable voucher lines and credit amounts.`
        );
        return;
      }

      onBulkImportEntries(uploadTargetUnit, parsed, replaceOnUpload);
      const uniqueUnits = Array.from(
        new Set(parsed.map((p) => CANTEEN_UNITS[p.unitId]?.shortLabel ?? p.unitId))
      );
      const unitLabelText = uniqueUnits.join(', ');
      const skippedParts: string[] = [];
      if (skippedDebits > 0) skippedParts.push(`${skippedDebits} debit/TDS row(s) ignored`);
      if (skippedOpening > 0) skippedParts.push(`${skippedOpening} opening balance ignored`);
      onNotify(
        `Imported ${parsed.length} expense ${parsed.length === 1 ? 'entry' : 'entries'} across ${unitLabelText} from ${lower.endsWith('.pdf') ? 'PDF' : 'Excel/CSV'}${
          skippedParts.length > 0 ? ` (${skippedParts.join(', ')})` : ''
        }.`
      );
    } catch {
      onNotify('Could not read file. Upload a valid .xlsx, .xls, .csv, or text-based .pdf sheet.');
    }
  };

  const handleExportCsv = () => {
    const label = selectedUnit === 'all' ? orgLabel : CANTEEN_UNITS[selectedUnit].shortLabel;
    const csv = exportCanteenToCsv(label, fy, filteredEntries);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${label.replace(/[^a-zA-Z0-9_-]/g, '_')}_Expenses_Segregation_${fy.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${label} Expense Segregation CSV.`);
  };

  // Monthly stacked bar chart geometry
  const chartW = 760;
  const chartH = 264;
  const padL = 56;
  const padR = 16;
  const padT = 26;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const slotW = plotW / Math.max(1, monthlySummary.length);

  // Horizontal bar chart geometry (Image 2 proportions)
  const hBarHeight = Math.max(240, groupedData.length * 36 + 44);
  const hLabelW = 148;
  const hPadR = 26;
  const hPadT = 12;
  const hPadB = 30;
  const hW = 600;
  const hPlotW = hW - hLabelW - hPadR;
  const hPlotH = hBarHeight - hPadT - hPadB;
  const hTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxBarValue * t);

  const groupTitle =
    groupBy === 'supplier'
      ? 'Expenses by supplier (Top 10)'
      : groupBy === 'useCase'
        ? 'Expenses by use case (Top 10)'
        : 'Expenses by organization / unit';

  return (
    <div className="space-y-5">
      {/* Hidden Excel / CSV / PDF upload input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.pdf,application/pdf"
        onChange={handleSpreadsheetUpload}
        className="hidden"
      />

      {/* Smart autocomplete datalists */}
      <datalist id="expense-usecase-suggestions">
        {useCaseSuggestions.map((uc) => (
          <option key={uc} value={uc} />
        ))}
      </datalist>
      <datalist id="expense-supplier-suggestions">
        {allSuppliers.map((sup) => (
          <option key={sup} value={sup} />
        ))}
      </datalist>

      {/* Clean Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#0f1e36] dark:text-white">
            Expense &amp; Supplier Segregation
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {orgLabel} · {fy} · Track multiple use cases (Gas Cylinder, Food, etc.) and suppliers per branch
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCanteenCreditTemplate(
                selectedUnit === 'all' ? orgLabel : CANTEEN_UNITS[selectedUnit].shortLabel,
                fy
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Template</span>
          </button>
          <button
            type="button"
            onClick={() =>
              triggerUploadForUnit(
                selectedUnit === 'all' ? (orgScope === 'jayam' ? 'jayam-1' : 'svj-1') : selectedUnit,
                false
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1a2f52] dark:bg-[#c4f934] dark:text-[#0f1e36] dark:hover:bg-[#d5fc64] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Expenses</span>
          </button>
        </div>
      </div>

      {/* ─── IMAGE 2 STYLE: 4-CARD KPI STRIP IN SOFT GRAY TRAY ─── */}
      <section
        aria-label="Expense summary metrics"
        className="rounded-xl bg-slate-200/70 p-3.5 dark:bg-slate-800/70"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-3.5 rounded-xl border border-slate-300/80 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900">
            <Receipt className="h-6 w-6 shrink-0 text-[#0f1e36] stroke-[1.6] dark:text-slate-200" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total expenses amount
              </div>
              <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums truncate">
                {formatINR(totalCredit, false)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-xl border border-slate-300/80 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900">
            <Clock className="h-6 w-6 shrink-0 text-[#0f1e36] stroke-[1.6] dark:text-slate-200" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly average
              </div>
              <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums truncate">
                {formatINR(monthlyAvg, false)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-xl border border-slate-300/80 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900">
            <Calendar className="h-6 w-6 shrink-0 text-[#0f1e36] stroke-[1.6] dark:text-slate-200" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active use cases
              </div>
              <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums">
                {filteredUseCaseCount}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-xl border border-slate-300/80 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900">
            <Store className="h-6 w-6 shrink-0 text-[#0f1e36] stroke-[1.6] dark:text-slate-200" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active suppliers
              </div>
              <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-[#0f1e36] dark:text-white tabular-nums">
                {filteredSupplierCount}
              </div>
            </div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] italic text-slate-600 dark:text-slate-400">
          <span>* in INR (₹) · {filteredEntries.length} expense entries · {formatPct(canteenPctOfTurnover, 2)} of turnover</span>
          {visibleOpeningBalance > 0 && (
            <span className="not-italic font-mono tabular-nums">
              Opening excl.: {formatINR(visibleOpeningBalance, false)}
            </span>
          )}
        </div>
      </section>

      {/* ─── FILTER BAR (Organization / Use Case / Supplier) ─── */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSelectedUnit('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedUnit === 'all'
                  ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              All Organizations
            </button>
            {availableUnits.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setSelectedUnit(u)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedUnit === u
                    ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {getUnitShortLabel(u)}
              </button>
            ))}
            {onAddOrganization && (
              <InlineAddOptionButton
                title="Add Organization"
                placeholder="e.g. Unit-3 Chennai"
                buttonSize="sm"
                className="ml-0.5"
                onAdd={(label) => {
                  const newId = onAddOrganization(label);
                  setSelectedUnit(newId);
                }}
              />
            )}
          </div>

          <div className="flex items-center gap-1">
            <select
              aria-label="Filter by use case"
              value={selectedUseCase}
              onChange={(e) => setSelectedUseCase(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Use Cases ({useCaseSuggestions.length})</option>
              {useCaseSuggestions.map((uc) => (
                <option key={uc} value={uc}>
                  {uc}
                </option>
              ))}
            </select>
            {onAddUseCase && (
              <InlineAddOptionButton
                title="Add Use Case"
                placeholder="e.g. Ice Cubes"
                buttonSize="sm"
                onAdd={(uc) => {
                  onAddUseCase('welfare', uc);
                  setSelectedUseCase(uc);
                }}
              />
            )}
          </div>

          <div className="flex items-center gap-1">
            <select
              aria-label="Filter by supplier"
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Suppliers ({allSuppliers.length})</option>
              {allSuppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
            {onAddSupplierContact && (
              <InlineAddOptionButton
                title="Add Supplier"
                placeholder="e.g. Sri Murugan Tea"
                buttonSize="sm"
                onAdd={(name) => {
                  onAddSupplierContact(name, selectedUseCase !== 'all' ? selectedUseCase : 'Canteen Food');
                  setSelectedSupplier(name);
                }}
              />
            )}
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSelectedUnit('all');
                setSelectedUseCase('all');
                setSelectedSupplier('all');
              }}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#d95f49] hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {([
            { id: 'supplier' as GroupByMode, label: 'By Supplier' },
            { id: 'useCase' as GroupByMode, label: 'By Use Case' },
            { id: 'unit' as GroupByMode, label: 'By Organization' },
          ]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setGroupBy(opt.id);
                setHoveredGroupKey(null);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                groupBy === opt.id
                  ? 'bg-white text-[#0f1e36] shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── IMAGE 2 STYLE: HORIZONTAL BAR CHART + DONUT CHART CARD ─── */}
      <section
        aria-label="Expense segregation charts"
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h3 className="text-lg font-bold tracking-tight text-[#0f1e36] dark:text-white">
              {groupTitle}
            </h3>
            <span className="text-xs italic text-slate-500 dark:text-slate-400">
              * in INR (₹)
            </span>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            {hoveredItem ? (
              <span className="font-mono text-[#0f1e36] dark:text-white tabular-nums">
                <strong>{hoveredItem.label}</strong>: {formatINR(hoveredItem.total, true)} ({hoveredItem.pct.toFixed(1)}% · {hoveredItem.count} {hoveredItem.count === 1 ? 'entry' : 'entries'})
              </span>
            ) : (
              <span>Click any bar, slice, or legend item to filter</span>
            )}
          </div>
        </div>

        {groupedData.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <UtensilsCrossed className="h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <h4 className="mt-3 text-sm font-semibold text-slate-800 dark:text-white">
              No expense entries match these filters
            </h4>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Add multiple use cases (like Gas Cylinder, Canteen Food, Tea &amp; Snacks) with supplier names and amounts — charts update automatically.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1a2f52] dark:bg-[#c4f934] dark:text-[#0f1e36]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add First Expenses</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 items-center gap-8 xl:grid-cols-12">
            {/* Left: Horizontal Bar Chart */}
            <div className="overflow-x-auto xl:col-span-7">
              <svg
                viewBox={`0 0 ${hW} ${hBarHeight}`}
                className="h-auto w-full min-w-[440px] select-none"
                role="img"
                aria-label={`${groupTitle} horizontal bar chart`}
              >
                {/* Vertical gridlines & X-axis ticks */}
                {hTicks.map((val, idx) => {
                  const x = hLabelW + (val / maxBarValue) * hPlotW;
                  return (
                    <g key={idx}>
                      <line
                        x1={x}
                        y1={hPadT}
                        x2={x}
                        y2={hPadT + hPlotH}
                        className={idx === 0 ? 'stroke-slate-400 dark:stroke-slate-600' : 'stroke-slate-200 dark:stroke-slate-800'}
                        strokeWidth={idx === 0 ? 1.2 : 1}
                      />
                      <text
                        x={x}
                        y={hBarHeight - 8}
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-400 font-mono text-[10.5px] tabular-nums"
                      >
                        {val === 0 ? '0' : formatCompactINR(val).replace('₹', '')}
                      </text>
                    </g>
                  );
                })}

                {/* Bars */}
                {groupedData.map((item, idx) => {
                  const rowH = hPlotH / groupedData.length;
                  const barH = Math.min(24, rowH * 0.72);
                  const y = hPadT + idx * rowH + (rowH - barH) / 2;
                  const barW = Math.max(2, (item.total / maxBarValue) * hPlotW);
                  const isHover = hoveredGroupKey === item.key;
                  const isSelected =
                    (groupBy === 'supplier' && selectedSupplier === item.key) ||
                    (groupBy === 'useCase' && selectedUseCase === item.key) ||
                    (groupBy === 'unit' && selectedUnit === item.key);
                  const shortLabel =
                    item.label.length > 20 ? `${item.label.slice(0, 19)}…` : item.label;

                  return (
                    <g
                      key={item.key}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredGroupKey(item.key)}
                      onMouseLeave={() => setHoveredGroupKey(null)}
                      onClick={() => handleGroupClick(item.key)}
                    >
                      <title>{`${item.label}: ${formatINR(item.total, true)} (${item.pct.toFixed(1)}%)`}</title>
                      <text
                        x={hLabelW - 10}
                        y={y + barH / 2 + 4}
                        textAnchor="end"
                        className={`text-[11px] ${
                          isHover || isSelected
                            ? 'fill-[#0f1e36] font-bold dark:fill-white'
                            : 'fill-slate-700 font-normal dark:fill-slate-300'
                        }`}
                      >
                        {shortLabel}
                      </text>
                      <rect
                        x={hLabelW}
                        y={y}
                        width={barW}
                        height={barH}
                        rx={1.5}
                        fill={isHover || isSelected ? BAR_HOVER_COLOR : BAR_COLOR}
                        opacity={hoveredGroupKey && !isHover ? 0.6 : 1}
                        className="transition-opacity duration-150"
                      />
                      {barW > 56 && (
                        <text
                          x={hLabelW + barW - 8}
                          y={y + barH / 2 + 3.5}
                          textAnchor="end"
                          className="fill-white font-mono text-[9.5px] font-semibold tabular-nums pointer-events-none"
                        >
                          {formatCompactINR(item.total)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Right: Donut Chart + Vertical Legend */}
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-center xl:col-span-5">
              <svg
                viewBox="0 0 260 260"
                className="h-56 w-56 shrink-0 select-none sm:h-60 sm:w-60"
                role="img"
                aria-label={`${groupTitle} donut chart`}
              >
                {donutSlices.map((slice) => {
                  const isHover = hoveredGroupKey === slice.key;
                  const darkText = !isDarkHex(slice.color);
                  return (
                    <g
                      key={slice.key}
                      className="cursor-pointer transition-transform duration-150"
                      style={{
                        transformOrigin: '130px 130px',
                        transform: isHover ? 'scale(1.03)' : 'scale(1)',
                        opacity: hoveredGroupKey && !isHover ? 0.68 : 1,
                      }}
                      onMouseEnter={() => setHoveredGroupKey(slice.key)}
                      onMouseLeave={() => setHoveredGroupKey(null)}
                      onClick={() => handleGroupClick(slice.key)}
                    >
                      <title>{`${slice.label}: ${formatINR(slice.total, true)} (${slice.pct.toFixed(1)}%)`}</title>
                      <path d={slice.path} fill={slice.color} />
                      {slice.pct >= 7 && (
                        <text
                          x={slice.labelPos.x}
                          y={slice.labelPos.y + 4}
                          textAnchor="middle"
                          className={`pointer-events-none font-mono text-[10.5px] font-semibold tabular-nums ${
                            darkText ? 'fill-slate-800' : 'fill-white'
                          }`}
                        >
                          {slice.pct.toFixed(1)}%
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Inner white center hole readout */}
                <circle cx="130" cy="130" r="52" className="fill-white dark:fill-slate-900" />
                <text
                  x="130"
                  y="126"
                  textAnchor="middle"
                  className="fill-slate-400 text-[9.5px] font-medium"
                >
                  {hoveredItem ? 'Selected' : 'Total'}
                </text>
                <text
                  x="130"
                  y="143"
                  textAnchor="middle"
                  className="fill-[#0f1e36] dark:fill-white font-mono text-[13px] font-bold tabular-nums"
                >
                  {formatCompactINR(hoveredItem ? hoveredItem.total : groupedTotal)}
                </text>
              </svg>

              {/* Right-aligned Legend */}
              <ul className="w-full max-w-[200px] space-y-2 text-xs">
                {groupedData.map((item) => {
                  const isHover = hoveredGroupKey === item.key;
                  const isSelected =
                    (groupBy === 'supplier' && selectedSupplier === item.key) ||
                    (groupBy === 'useCase' && selectedUseCase === item.key) ||
                    (groupBy === 'unit' && selectedUnit === item.key);
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        onMouseEnter={() => setHoveredGroupKey(item.key)}
                        onMouseLeave={() => setHoveredGroupKey(null)}
                        onClick={() => handleGroupClick(item.key)}
                        className={`flex w-full items-center gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors ${
                          isHover || isSelected
                            ? 'bg-slate-100 font-semibold text-[#0f1e36] dark:bg-slate-800 dark:text-white'
                            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* ─── COMPACT UNIT UPLOAD STRIP (Preserves Excel/PDF Bulk Upload per Unit) ─── */}
      <div className="no-print grid grid-cols-1 gap-3 md:grid-cols-3">
        {availableUnits.map((unitId) => {
          const shortLabel = getUnitShortLabel(unitId);
          const unitEntries = scopedEntries.filter((e) => e.unitId === unitId);
          const unitTotal = unitEntries.reduce((s, e) => s + e.creditAmount, 0);
          return (
            <div
              key={unitId}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Building2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0f1e36] dark:text-white truncate">
                    {shortLabel}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatCompactINR(unitTotal)} · {unitEntries.length} entries
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerUploadForUnit(unitId, false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-[#0f1e36] hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerUploadForUnit(unitId, true)}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap"
                >
                  Replace
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── MONTH-WISE STACKED BAR CHART (Reacts dynamically to all filters) ─── */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0f1e36] dark:text-white">
              Month-Wise Expenses ({fy})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stacked by organization — reflects active unit, use case, and supplier filters
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            {availableUnits.includes('svj-1') && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#1b6d8f]" aria-hidden="true" />
                SVJ-1
              </span>
            )}
            {availableUnits.includes('svj-2') && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#4c809e]" aria-hidden="true" />
                SVJ Unit-2
              </span>
            )}
            {availableUnits.includes('jayam-1') && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#d95f49]" aria-hidden="true" />
                Jayam-1
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="h-auto w-full min-w-[560px] select-none"
            role="img"
            aria-label="Month-wise Expenses Stacked Bar Chart"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = maxMonthlyCredit * t;
              const y = padT + plotH - t * plotH;
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={chartW - padR}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 dark:fill-slate-400 font-mono text-[9.5px] tabular-nums"
                  >
                    {formatCompactINR(val)}
                  </text>
                </g>
              );
            })}

            {monthlySummary.map((m, idx) => {
              const barW = Math.min(44, slotW * 0.72);
              const x = padL + idx * slotW + (slotW - barW) / 2;
              const baseY = padT + plotH;

              const hSvj1 = (m.svj1 / maxMonthlyCredit) * plotH;
              const hSvj2 = (m.svj2 / maxMonthlyCredit) * plotH;
              const hJayam1 = (m.jayam1 / maxMonthlyCredit) * plotH;
              const isHover = hoveredMonthIdx === idx;

              return (
                <g
                  key={m.month}
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                >
                  <rect
                    x={padL + idx * slotW}
                    y={padT}
                    width={slotW}
                    height={plotH}
                    fill={isHover ? 'rgba(27,109,143,0.06)' : 'transparent'}
                  />
                  {hSvj1 > 0 && (
                    <g>
                      <rect
                        x={x}
                        y={baseY - hSvj1}
                        width={barW}
                        height={hSvj1}
                        rx={hSvj2 === 0 && hJayam1 === 0 ? 2 : 0}
                        fill="#1b6d8f"
                      />
                      {hSvj1 >= 18 && (
                        <text
                          x={x + barW / 2}
                          y={baseY - hSvj1 / 2 + 3}
                          textAnchor="middle"
                          className="fill-white font-sans text-[8.5px] font-semibold tracking-tight"
                        >
                          SVJ-1
                        </text>
                      )}
                    </g>
                  )}
                  {hSvj2 > 0 && (
                    <g>
                      <rect
                        x={x}
                        y={baseY - hSvj1 - hSvj2}
                        width={barW}
                        height={hSvj2}
                        rx={hJayam1 === 0 ? 2 : 0}
                        fill="#4c809e"
                      />
                      {hSvj2 >= 16 && (
                        <text
                          x={x + barW / 2}
                          y={baseY - hSvj1 - hSvj2 / 2 + 3}
                          textAnchor="middle"
                          className="fill-white font-sans text-[8.5px] font-semibold tracking-tight"
                        >
                          SVJ-2
                        </text>
                      )}
                    </g>
                  )}
                  {hJayam1 > 0 && (
                    <g>
                      <rect
                        x={x}
                        y={baseY - hSvj1 - hSvj2 - hJayam1}
                        width={barW}
                        height={hJayam1}
                        rx={2}
                        fill="#d95f49"
                      />
                      {hJayam1 >= 16 && (
                        <text
                          x={x + barW / 2}
                          y={baseY - hSvj1 - hSvj2 - hJayam1 / 2 + 3}
                          textAnchor="middle"
                          className="fill-white font-sans text-[8.5px] font-semibold tracking-tight"
                        >
                          Jayam
                        </text>
                      )}
                    </g>
                  )}
                  {m.total > 0 && (
                    <text
                      x={x + barW / 2}
                      y={baseY - hSvj1 - hSvj2 - hJayam1 - 6}
                      textAnchor="middle"
                      className="fill-slate-800 dark:fill-slate-200 font-mono text-[9px] font-semibold tabular-nums"
                    >
                      {formatCompactINR(m.total)}
                    </text>
                  )}
                  <text
                    x={padL + idx * slotW + slotW / 2}
                    y={chartH - 12}
                    textAnchor="middle"
                    className={`text-[10.5px] ${
                      isHover
                        ? 'fill-[#0f1e36] font-bold dark:fill-white'
                        : 'fill-slate-600 dark:fill-slate-400'
                    }`}
                  >
                    {m.short}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
          {hoveredMonthIdx !== null ? (
            <>
              <span className="font-semibold text-[#0f1e36] dark:text-white">
                {monthlySummary[hoveredMonthIdx].month}
              </span>
              <span className="font-mono tabular-nums">
                {monthlySummary[hoveredMonthIdx].svj1 > 0 &&
                  `SVJ-1: ${formatCompactINR(monthlySummary[hoveredMonthIdx].svj1)} · `}
                {monthlySummary[hoveredMonthIdx].svj2 > 0 &&
                  `SVJ-2: ${formatCompactINR(monthlySummary[hoveredMonthIdx].svj2)} · `}
                {monthlySummary[hoveredMonthIdx].jayam1 > 0 &&
                  `Jayam: ${formatCompactINR(monthlySummary[hoveredMonthIdx].jayam1)} · `}
                Total: {formatINR(monthlySummary[hoveredMonthIdx].total, true)} ·{' '}
                <strong className="text-[#0f1e36] dark:text-white">
                  {formatPct(monthlySummary[hoveredMonthIdx].pct, 2)}
                </strong>
              </span>
            </>
          ) : (
            <span>Hover any month bar to view organization totals and expense % of turnover.</span>
          )}
        </div>
      </div>

      {/* ─── SEGREGATED EXPENSE LEDGER & MONTHLY SUMMARY TABLE ─── */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="no-print flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSubTab('vouchers')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'vouchers'
                  ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Expense Entries ({filteredEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('monthly')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'monthly'
                  ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Month-Wise Summary
            </button>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Showing {formatINR(totalCredit, true)} across {filteredEntries.length} entries
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              No expense entries logged for this selection
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Click Add Expenses to enter multiple use cases and suppliers at once, or upload an Excel/PDF sheet.
            </p>
          </div>
        ) : subTab === 'vouchers' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Date</th>
                  <th scope="col" className="px-3 py-3 whitespace-nowrap">Organization</th>
                  <th scope="col" className="px-3 py-3 whitespace-nowrap">Use Case</th>
                  <th scope="col" className="px-3 py-3 min-w-[160px]">Supplier</th>
                  <th scope="col" className="px-3 py-3 whitespace-nowrap">Voucher No</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Amount (₹)</th>
                  <th scope="col" className="no-print px-3 py-3 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {entry.date}
                    </td>
                    <td className="px-3 py-3 font-semibold text-[#0f1e36] dark:text-sky-300 whitespace-nowrap">
                      {CANTEEN_UNITS[entry.unitId]?.shortLabel ?? entry.unitId}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {getUseCase(entry)}
                    </td>
                    <td className="px-3 py-3 text-slate-700 dark:text-slate-300">
                      {getSupplier(entry)}
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {entry.voucherNo}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                      {formatINR(entry.creditAmount, true)}
                    </td>
                    <td className="no-print px-3 py-2 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(entry)}
                          aria-label={`Edit ${getUseCase(entry)}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0f1e36] dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteEntry(entry.id, entry.unitId);
                            onNotify(`Removed ${getUseCase(entry)} (${getSupplier(entry)}).`);
                          }}
                          aria-label={`Remove ${getUseCase(entry)}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-300 bg-[#0f1e36] text-white dark:border-slate-700 dark:bg-slate-950">
                  <th scope="row" colSpan={5} className="px-4 py-3 text-left font-semibold">
                    Total Expenses ({filteredEntries.length} Entries)
                  </th>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-[#c4f934] tabular-nums whitespace-nowrap">
                    {formatINR(totalCredit, true)}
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
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Month</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Turnover (₹)</th>
                  {availableUnits.includes('jayam-1') && (
                    <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Jayam-1</th>
                  )}
                  {availableUnits.includes('svj-1') && (
                    <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">SVJ-1</th>
                  )}
                  {availableUnits.includes('svj-2') && (
                    <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">SVJ Unit-2</th>
                  )}
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Total Expenses</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">% of Turnover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthlySummary.map((m) => (
                  <tr key={m.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <th scope="row" className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {m.month}
                    </th>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {formatINR(m.turnover, false)}
                    </td>
                    {availableUnits.includes('jayam-1') && (
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatINR(m.jayam1, true)}
                      </td>
                    )}
                    {availableUnits.includes('svj-1') && (
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatINR(m.svj1, true)}
                      </td>
                    )}
                    {availableUnits.includes('svj-2') && (
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatINR(m.svj2, true)}
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                      {formatINR(m.total, true)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        m.pct !== null && m.pct > settings.canteenTargetPct
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-[#1b6d8f] dark:text-sky-300'
                      }`}
                    >
                      {formatPct(m.pct, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-300 bg-[#0f1e36] text-white dark:border-slate-700 dark:bg-slate-950">
                  <th scope="row" className="px-4 py-3 font-semibold">Grand Total</th>
                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {formatINR(grandTurnover, false)}
                  </td>
                  {availableUnits.includes('jayam-1') && (
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      {formatINR(jayam1Total, true)}
                    </td>
                  )}
                  {availableUnits.includes('svj-1') && (
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      {formatINR(svj1Total, true)}
                    </td>
                  )}
                  {availableUnits.includes('svj-2') && (
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      {formatINR(svj2Total, true)}
                    </td>
                  )}
                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {formatINR(totalCredit, true)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-[#c4f934] tabular-nums whitespace-nowrap">
                    {formatPct(canteenPctOfTurnover, 2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* ─── MULTI-ROW ADD EXPENSES MODAL ─── */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="multi-expense-modal-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h2
                  id="multi-expense-modal-title"
                  className="text-base font-bold text-[#0f1e36] dark:text-white"
                >
                  Add Multiple Expenses &amp; Suppliers
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter one or more use cases (e.g. Gas Cylinder, Canteen Food) with supplier names and amounts — graphs update immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveBatch} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="space-y-3">
                  {batchRows.map((row, idx) => {
                    const supOpts = getSupplierOptionsForUseCase(row.useCase);
                    return (
                    <div
                      key={row.key}
                      className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-start dark:border-slate-700 dark:bg-slate-800/40"
                    >
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Organization
                        </label>
                        <div className="mt-1 flex items-center gap-1">
                          <select
                            value={row.unitId}
                            onChange={(e) =>
                              updateBatchRow(row.key, { unitId: e.target.value as CanteenUnitId })
                            }
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          >
                            {availableUnits.map((u) => (
                              <option key={u} value={u}>
                                {getUnitShortLabel(u)}
                              </option>
                            ))}
                          </select>
                          {onAddOrganization && (
                            <InlineAddOptionButton
                              title="Add Organization"
                              placeholder="e.g. Unit-3"
                              buttonSize="sm"
                              onAdd={(label) => {
                                const newId = onAddOrganization(label);
                                updateBatchRow(row.key, { unitId: newId });
                              }}
                            />
                          )}
                        </div>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Use Case #{idx + 1}
                        </label>
                        <input
                          type="text"
                          required
                          list="expense-usecase-suggestions"
                          value={row.useCase}
                          onChange={(e) => updateBatchRow(row.key, { useCase: e.target.value })}
                          placeholder="e.g. Tea, Gas Cylinder"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        {useCaseSuggestions.length > 0 && (
                          <div className="mt-1 flex items-center gap-1">
                            <select
                              aria-label={`Select saved use case for row ${idx + 1}`}
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  updateBatchRow(row.key, { useCase: e.target.value });
                                }
                              }}
                              className="min-w-0 flex-1 rounded-md border border-slate-200/80 bg-white px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                            >
                              <option value="">Quick pick use case…</option>
                              {adminUseCases.length > 0 && (
                                <optgroup label="From Admin & Suppliers">
                                  {adminUseCases.map((uc) => (
                                    <option key={`adm-${uc}`} value={uc}>
                                      {uc}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              <optgroup label="Standard & Saved">
                                {useCaseSuggestions
                                  .filter((uc) => !adminUseCases.includes(uc))
                                  .map((uc) => (
                                    <option key={`std-${uc}`} value={uc}>
                                      {uc}
                                    </option>
                                  ))}
                              </optgroup>
                            </select>
                            {onAddUseCase && (
                              <InlineAddOptionButton
                                title="Add Use Case"
                                placeholder="e.g. Fuel"
                                buttonSize="sm"
                                onAdd={(uc) => {
                                  onAddUseCase('welfare', uc);
                                  updateBatchRow(row.key, { useCase: uc });
                                }}
                              />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Supplier Name
                        </label>
                        <input
                          type="text"
                          required
                          list="expense-supplier-suggestions"
                          value={row.supplierName}
                          onChange={(e) => updateBatchRow(row.key, { supplierName: e.target.value })}
                          placeholder="Type or select supplier"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        {allSuppliers.length > 0 && (
                          <div className="mt-1 flex items-center gap-1">
                            <select
                              aria-label={`Select supplier for row ${idx + 1}`}
                              value=""
                              onChange={(e) => {
                                const picked = e.target.value;
                                if (!picked) return;
                                const patch: Partial<BatchRowDraft> = { supplierName: picked };
                                if (!row.useCase.trim()) {
                                  const autoUc = getFirstUseCaseForSupplier(picked);
                                  if (autoUc) patch.useCase = autoUc;
                                }
                                updateBatchRow(row.key, patch);
                              }}
                              className="min-w-0 flex-1 rounded-md border border-slate-200/80 bg-white px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                            >
                              <option value="">
                                {supOpts.matching.length > 0
                                  ? `Select supplier (${supOpts.matching.length} matching)…`
                                  : 'Pick from Admin & Suppliers…'}
                              </option>
                              {supOpts.matching.length > 0 && (
                                <optgroup label="Matching Suppliers">
                                  {supOpts.matching.map((sup) => (
                                    <option key={`match-${sup}`} value={sup}>
                                      {sup}
                                      {supOpts.adminMeta.get(sup) ? ` — ${supOpts.adminMeta.get(sup)}` : ''}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {supOpts.others.length > 0 && (
                                <optgroup label={supOpts.matching.length > 0 ? 'All Other Suppliers' : 'Admin & Saved Suppliers'}>
                                  {supOpts.others.map((sup) => (
                                    <option key={`oth-${sup}`} value={sup}>
                                      {sup}
                                      {supOpts.adminMeta.get(sup) ? ` — ${supOpts.adminMeta.get(sup)}` : ''}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                            {onAddSupplierContact && (
                              <InlineAddOptionButton
                                title="Add New Supplier"
                                placeholder="e.g. Murugan Tea"
                                buttonSize="sm"
                                onAdd={(name) => {
                                  onAddSupplierContact(name, row.useCase.trim() || 'Canteen Food');
                                  updateBatchRow(row.key, { supplierName: name });
                                }}
                              />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Date / Month
                        </label>
                        <input
                          type="text"
                          value={row.date}
                          onChange={(e) => updateBatchRow(row.key, { date: e.target.value })}
                          placeholder="e.g. 15-Dec-26"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </div>

                      <div className="flex items-end gap-1.5 sm:col-span-2">
                        <div className="flex-1">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Amount (₹)
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={row.creditAmount}
                            onChange={(e) => updateBatchRow(row.key, { creditAmount: e.target.value })}
                            placeholder="0"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </div>
                        {batchRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeBatchRow(row.key)}
                            aria-label="Remove row"
                            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addAnotherRow}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3.5 py-2 text-xs font-semibold text-[#0f1e36] hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Another Expense Row</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Batch Total ({batchRows.length} {batchRows.length === 1 ? 'row' : 'rows'}):{' '}
                  <strong className="font-mono text-sm text-[#0f1e36] dark:text-[#c4f934] tabular-nums">
                    {formatINR(batchTotal, true)}
                  </strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(false)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1a2f52] dark:bg-[#c4f934] dark:text-[#0f1e36]"
                  >
                    Save All Entries
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── EDIT SINGLE ENTRY MODAL ─── */}
      {editingEntry && editDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-expense-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 id="edit-expense-modal-title" className="text-base font-bold text-[#0f1e36] dark:text-white">
                Edit Expense Entry
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setEditDraft(null);
                }}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 px-6 py-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Organization / Unit
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <select
                    value={editDraft.unitId}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, unitId: e.target.value as CanteenUnitId })
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {availableUnits.map((u) => (
                      <option key={u} value={u}>
                        {getUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                  {onAddOrganization && (
                    <InlineAddOptionButton
                      title="Add Organization"
                      placeholder="e.g. Unit-3"
                      onAdd={(label) => {
                        const newId = onAddOrganization(label);
                        setEditDraft({ ...editDraft, unitId: newId });
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Use Case
                  </label>
                  <input
                    type="text"
                    required
                    list="expense-usecase-suggestions"
                    value={editDraft.useCase}
                    onChange={(e) => setEditDraft({ ...editDraft, useCase: e.target.value })}
                    placeholder="e.g. Tea, Gas Cylinder"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  {useCaseSuggestions.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1">
                      <select
                        aria-label="Pick saved use case"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            setEditDraft({ ...editDraft, useCase: e.target.value });
                          }
                        }}
                        className="min-w-0 flex-1 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <option value="">Quick pick use case…</option>
                        {adminUseCases.length > 0 && (
                          <optgroup label="From Admin & Suppliers">
                            {adminUseCases.map((uc) => (
                              <option key={`edit-adm-${uc}`} value={uc}>
                                {uc}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="Standard & Saved">
                          {useCaseSuggestions
                            .filter((uc) => !adminUseCases.includes(uc))
                            .map((uc) => (
                              <option key={`edit-std-${uc}`} value={uc}>
                                {uc}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                      {onAddUseCase && (
                        <InlineAddOptionButton
                          title="Add Use Case"
                          placeholder="e.g. Tea & Coffee"
                          buttonSize="sm"
                          onAdd={(uc) => {
                            onAddUseCase('welfare', uc);
                            setEditDraft({ ...editDraft, useCase: uc });
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Supplier Name
                  </label>
                  <input
                    type="text"
                    required
                    list="expense-supplier-suggestions"
                    value={editDraft.supplierName}
                    onChange={(e) => setEditDraft({ ...editDraft, supplierName: e.target.value })}
                    placeholder="Type or select supplier name"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  {(() => {
                    const supOpts = getSupplierOptionsForUseCase(editDraft.useCase);
                    if (allSuppliers.length === 0 && !onAddSupplierContact) return null;
                    return (
                      <div className="mt-1.5 flex items-center gap-1">
                        <select
                          aria-label="Pick supplier from Admin and Suppliers"
                          value=""
                          onChange={(e) => {
                            const picked = e.target.value;
                            if (!picked) return;
                            const nextDraft = { ...editDraft, supplierName: picked };
                            if (!editDraft.useCase.trim()) {
                              const autoUc = getFirstUseCaseForSupplier(picked);
                              if (autoUc) nextDraft.useCase = autoUc;
                            }
                            setEditDraft(nextDraft);
                          }}
                          className="min-w-0 flex-1 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <option value="">
                            {supOpts.matching.length > 0
                              ? `Select supplier (${supOpts.matching.length} matching)…`
                              : 'Pick from Admin & Suppliers…'}
                          </option>
                          {supOpts.matching.length > 0 && (
                            <optgroup label="Matching Suppliers">
                              {supOpts.matching.map((sup) => (
                                <option key={`edit-match-${sup}`} value={sup}>
                                  {sup}
                                  {supOpts.adminMeta.get(sup) ? ` — ${supOpts.adminMeta.get(sup)}` : ''}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {supOpts.others.length > 0 && (
                            <optgroup label={supOpts.matching.length > 0 ? 'All Other Suppliers' : 'Admin & Saved Suppliers'}>
                              {supOpts.others.map((sup) => (
                                <option key={`edit-oth-${sup}`} value={sup}>
                                  {sup}
                                  {supOpts.adminMeta.get(sup) ? ` — ${supOpts.adminMeta.get(sup)}` : ''}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        {onAddSupplierContact && (
                          <InlineAddOptionButton
                            title="Add New Supplier"
                            placeholder="e.g. Sri Murugan Tea"
                            buttonSize="sm"
                            onAdd={(name) => {
                              onAddSupplierContact(name, editDraft.useCase.trim() || 'Canteen Food');
                              setEditDraft({ ...editDraft, supplierName: name });
                            }}
                          />
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="text"
                    value={editDraft.date}
                    onChange={(e) => setEditDraft({ ...editDraft, date: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={editDraft.creditAmount}
                    onChange={(e) => setEditDraft({ ...editDraft, creditAmount: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-right font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Voucher No
                </label>
                <input
                  type="text"
                  value={editDraft.voucherNo}
                  onChange={(e) => setEditDraft({ ...editDraft, voucherNo: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setEditDraft(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1a2f52] dark:bg-[#c4f934] dark:text-[#0f1e36]"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
