import {
  ArrowRight,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Gift,
  HardHat,
  HeartHandshake,
  Layers,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Shirt,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  AdminCategoryId,
  AdminContact,
  CanteenCreditEntry,
  CustomAdminCategory,
  CustomOrganizationUnit,
  OrgScope,
} from '../types/salary';
import {
  ADMIN_CATEGORIES,
  DEFAULT_USE_CASES_BY_CATEGORY,
  downloadAdminContactsTemplate,
  exportAdminContactsCsv,
  exportAdminContactsExcel,
  parseAdminContactsSpreadsheet,
} from '../utils/adminExcel';
import { readSpreadsheetRows } from '../utils/excel';
import { formatCompactINR, formatINR } from '../utils/formatters';
import { InlineAddOptionButton } from './InlineAddOption';

interface BatchSupplierRow {
  key: string;
  name: string;
  contactPerson: string;
  phone: string;
  branch: string;
  email: string;
  gstNo: string;
  address: string;
  notes: string;
}

function makeBatchRow(branch: string): BatchSupplierRow {
  return {
    key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    contactPerson: '',
    phone: '',
    branch,
    email: '',
    gstNo: '',
    address: '',
    notes: '',
  };
}

interface AdminDirectoryPanelProps {
  activeScope: OrgScope;
  orgLabel: string;
  contacts: AdminContact[];
  canteenEntries?: CanteenCreditEntry[];
  customCategories?: CustomAdminCategory[];
  customUseCasesByCategory?: Record<string, string[]>;
  customOrganizations?: CustomOrganizationUnit[];
  initialCategory?: 'all' | AdminCategoryId;
  onAdd: (contact: Omit<AdminContact, 'id' | 'updatedAt'>) => void;
  onUpdate: (contact: AdminContact) => void;
  onDelete: (id: string) => void;
  onBulkImport: (items: AdminContact[]) => void;
  onAddCategory: (label: string) => string;
  onAddUseCase: (categoryId: string, useCase: string) => void;
  onAddOrganization: (label: string) => string;
  onJumpToExpenses?: () => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_ICONS: Record<string, typeof Package> = {
  suppliers: Package,
  uniforms: Shirt,
  ppe: HardHat,
  transports: Truck,
  welfare: HeartHandshake,
  maintenance: Wrench,
  stores: Store,
  festival: Sparkles,
  'diary-gifts': Gift,
};

function getExpenseUseCase(e: CanteenCreditEntry): string {
  const raw = (e.useCase || '').trim();
  if (raw) return raw;
  const part = (e.particulars || '').toLowerCase();
  if (part.includes('gas') || part.includes('lpg') || part.includes('cylinder')) return 'Gas Cylinder';
  if (part.includes('tea') || part.includes('coffee') || part.includes('snack')) return 'Tea & Snacks';
  if (part.includes('water')) return 'Drinking Water';
  if (part.includes('grocer') || part.includes('provision') || part.includes('rice')) return 'Groceries';
  return 'Canteen Food';
}

function getExpenseSupplier(e: CanteenCreditEntry): string {
  const raw = (e.supplierName || '').trim();
  if (raw && raw !== 'Unspecified Supplier') return raw;
  return '';
}

function tokenizeItems(itemsStr: string | undefined): string[] {
  return (itemsStr || '')
    .split(/[,;/|\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function matchesUseCase(text: string | undefined, useCase: string): boolean {
  const q = useCase.trim().toLowerCase();
  if (!q) return true;
  const hay = (text || '').toLowerCase();
  if (!hay) return false;
  if (hay.includes(q)) return true;
  const tokens = q.split(/[\s&/]+/).filter((t) => t.length >= 3);
  return tokens.some((t) => hay.includes(t));
}

export function AdminDirectoryPanel({
  activeScope,
  orgLabel,
  contacts,
  canteenEntries = [],
  customCategories = [],
  customUseCasesByCategory = {},
  customOrganizations = [],
  initialCategory = 'all',
  onAdd,
  onUpdate,
  onDelete,
  onBulkImport,
  onAddCategory,
  onAddUseCase,
  onAddOrganization,
  onJumpToExpenses,
  onNotify,
}: AdminDirectoryPanelProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | AdminCategoryId>(initialCategory);
  const [selectedUseCase, setSelectedUseCase] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchRows, setBatchRows] = useState<BatchSupplierRow[]>(() => [
    makeBatchRow(activeScope),
    makeBatchRow(activeScope),
    makeBatchRow(activeScope),
  ]);
  const [editing, setEditing] = useState<AdminContact | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<Omit<AdminContact, 'id' | 'updatedAt'>>({
    category: 'suppliers',
    branch: activeScope,
    name: '',
    contactPerson: '',
    phone: '',
    altPhone: '',
    email: '',
    address: '',
    gstNo: '',
    itemsSupplied: '',
    notes: '',
  });

  const allCategories = useMemo(() => {
    return [...ADMIN_CATEGORIES, ...customCategories];
  }, [customCategories]);

  const branchOptions = useMemo(() => {
    const base = [
      { id: 'group', label: 'Both Branches (Group)' },
      { id: 'jayam', label: 'Jayam (Branch 1)' },
      { id: 'svj', label: 'SVJ Lasertech (Branch 2)' },
    ];
    const extras = customOrganizations.map((o) => ({ id: o.id, label: o.label }));
    return [...base, ...extras];
  }, [customOrganizations]);

  const getBranchBadge = (branchId: string) => {
    if (branchId === 'group') return 'All / Group';
    if (branchId === 'jayam') return 'Jayam-1';
    if (branchId === 'svj') return 'SVJ-2';
    return customOrganizations.find((o) => o.id === branchId)?.shortLabel ?? branchId;
  };

  const scopedContacts = useMemo(() => {
    if (activeScope === 'group') return contacts;
    return contacts.filter((c) => {
      if (c.branch === 'group' || c.branch === activeScope) return true;
      const custom = customOrganizations.find((o) => o.id === c.branch);
      return custom ? custom.branchId === activeScope : false;
    });
  }, [contacts, activeScope, customOrganizations]);

  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = { all: scopedContacts.length };
    for (const cat of allCategories) map[cat.id] = 0;
    for (const c of scopedContacts) {
      map[c.category] = (map[c.category] ?? 0) + 1;
    }
    return map;
  }, [scopedContacts, allCategories]);

  // Build expense stats keyed by normalized supplier name and use case
  const expenseStats = useMemo(() => {
    const bySupplier = new Map<string, { displayName: string; total: number; count: number; useCases: Set<string> }>();
    const byUseCase = new Map<string, { total: number; count: number; suppliers: Set<string> }>();

    canteenEntries.forEach((e) => {
      const uc = getExpenseUseCase(e);
      const ucKey = uc.toLowerCase();
      const sup = getExpenseSupplier(e);

      const uEntry = byUseCase.get(ucKey) ?? { total: 0, count: 0, suppliers: new Set<string>() };
      uEntry.total += e.creditAmount;
      uEntry.count += 1;
      if (sup) uEntry.suppliers.add(sup);
      byUseCase.set(ucKey, uEntry);

      if (sup) {
        const sKey = sup.toLowerCase();
        const sEntry = bySupplier.get(sKey) ?? {
          displayName: sup,
          total: 0,
          count: 0,
          useCases: new Set<string>(),
        };
        sEntry.total += e.creditAmount;
        sEntry.count += 1;
        sEntry.useCases.add(uc);
        bySupplier.set(sKey, sEntry);
      }
    });

    return { bySupplier, byUseCase };
  }, [canteenEntries]);

  // Build Use Cases for the currently selected category (merging defaults + custom + contact items + welfare expenses)
  const useCasesForCategory = useMemo(() => {
    if (selectedCategory === 'all') return [];
    const seen = new Map<string, string>();
    const addUc = (label: string) => {
      const trimmed = label.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) seen.set(key, trimmed);
    };

    (DEFAULT_USE_CASES_BY_CATEGORY[selectedCategory] ?? []).forEach(addUc);
    (customUseCasesByCategory[selectedCategory] ?? []).forEach(addUc);

    scopedContacts
      .filter((c) => c.category === selectedCategory)
      .forEach((c) => tokenizeItems(c.itemsSupplied).forEach(addUc));

    // For Welfare Suppliers, automatically surface every use case logged inside Expenses too!
    if (selectedCategory === 'welfare') {
      canteenEntries.forEach((e) => addUc(getExpenseUseCase(e)));
    }

    return Array.from(seen.values()).map((label) => {
      const contactMatches = scopedContacts.filter(
        (c) => c.category === selectedCategory && (matchesUseCase(c.itemsSupplied, label) || matchesUseCase(c.name, label))
      );
      const expStat = expenseStats.byUseCase.get(label.toLowerCase());
      const mergedSupplierNames = new Set<string>();
      contactMatches.forEach((c) => mergedSupplierNames.add(c.name.toLowerCase()));
      if (selectedCategory === 'welfare' && expStat) {
        expStat.suppliers.forEach((s) => mergedSupplierNames.add(s.toLowerCase()));
      }
      return {
        label,
        supplierCount: mergedSupplierNames.size,
        contactCount: contactMatches.length,
        expenseTotal: selectedCategory === 'welfare' ? expStat?.total ?? 0 : expStat?.total ?? 0,
        expenseCount: expStat?.count ?? 0,
      };
    });
  }, [selectedCategory, scopedContacts, customUseCasesByCategory, canteenEntries, expenseStats]);

  // Expense-only suppliers matching the selected category + use case (so Expenses module reflects here immediately!)
  const expenseOnlySuppliersForSelection = useMemo(() => {
    if (!selectedUseCase) return [];
    const existingNames = new Set(scopedContacts.map((c) => c.name.trim().toLowerCase()));
    const result: Array<{ name: string; total: number; count: number; useCases: string[] }> = [];

    expenseStats.bySupplier.forEach((stat, key) => {
      if (existingNames.has(key)) return;
      const matchesUc = Array.from(stat.useCases).some((uc) => matchesUseCase(uc, selectedUseCase));
      if (!matchesUc) return;
      const q = searchQuery.trim().toLowerCase();
      if (q && !stat.displayName.toLowerCase().includes(q)) return;
      result.push({
        name: stat.displayName,
        total: stat.total,
        count: stat.count,
        useCases: Array.from(stat.useCases),
      });
    });

    return result.sort((a, b) => b.total - a.total);
  }, [selectedUseCase, scopedContacts, expenseStats, searchQuery]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedContacts.filter((c) => {
      if (selectedCategory !== 'all' && c.category !== selectedCategory) return false;
      if (selectedCategory !== 'all' && selectedUseCase) {
        const hit =
          matchesUseCase(c.itemsSupplied, selectedUseCase) ||
          matchesUseCase(c.name, selectedUseCase) ||
          matchesUseCase(c.notes, selectedUseCase);
        if (!hit) return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.itemsSupplied ?? '').toLowerCase().includes(q) ||
        (c.address ?? '').toLowerCase().includes(q) ||
        (c.gstNo ?? '').toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [scopedContacts, selectedCategory, selectedUseCase, searchQuery]);

  const openAddModal = (catOverride?: AdminCategoryId, useCaseOverride?: string) => {
    setEditing(null);
    const targetCat = catOverride ?? (selectedCategory === 'all' ? 'suppliers' : selectedCategory);
    setDraft({
      category: targetCat,
      branch: activeScope,
      name: '',
      contactPerson: '',
      phone: '',
      altPhone: '',
      email: '',
      address: '',
      gstNo: '',
      itemsSupplied: useCaseOverride ?? selectedUseCase ?? '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (c: AdminContact) => {
    setEditing(c);
    setDraft({
      category: c.category,
      branch: c.branch,
      name: c.name,
      contactPerson: c.contactPerson,
      phone: c.phone,
      altPhone: c.altPhone ?? '',
      email: c.email ?? '',
      address: c.address ?? '',
      gstNo: c.gstNo ?? '',
      itemsSupplied: c.itemsSupplied ?? '',
      notes: c.notes ?? '',
    });
    setModalOpen(true);
  };

  const saveSingleDraft = (keepOpenForAnother: boolean) => {
    if (!draft.name.trim()) return;
    // Automatically register any new use cases listed in itemsSupplied
    tokenizeItems(draft.itemsSupplied).forEach((tok) => {
      onAddUseCase(draft.category, tok);
    });

    if (editing) {
      onUpdate({
        ...editing,
        ...draft,
        name: draft.name.trim(),
        updatedAt: new Date().toISOString(),
      });
      onNotify(`Updated ${draft.name.trim()}.`);
      setModalOpen(false);
    } else {
      onAdd({
        ...draft,
        name: draft.name.trim(),
      });
      onNotify(`Added ${draft.name.trim()} — synced with Expenses dropdowns.`);
      if (keepOpenForAnother) {
        setDraft((prev) => ({
          ...prev,
          name: '',
          contactPerson: '',
          phone: '',
          altPhone: '',
          email: '',
          address: '',
          gstNo: '',
          notes: '',
        }));
      } else {
        setModalOpen(false);
      }
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveSingleDraft(false);
  };

  const openBatchModal = () => {
    setBatchRows([makeBatchRow(activeScope), makeBatchRow(activeScope), makeBatchRow(activeScope)]);
    setBatchModalOpen(true);
  };

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const targetCat: AdminCategoryId = selectedCategory === 'all' ? 'welfare' : selectedCategory;
    const targetUc = selectedUseCase ?? '';
    const valid = batchRows.filter((r) => r.name.trim());
    if (valid.length === 0) {
      onNotify('Enter at least one supplier name to save.');
      return;
    }
    const now = new Date().toISOString();
    const created: AdminContact[] = valid.map((r, idx) => ({
      id: `adm-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      category: targetCat,
      branch: r.branch || activeScope,
      name: r.name.trim(),
      contactPerson: r.contactPerson.trim(),
      phone: r.phone.trim(),
      email: r.email.trim(),
      gstNo: r.gstNo.trim(),
      address: r.address.trim(),
      itemsSupplied: targetUc,
      notes: r.notes.trim(),
      updatedAt: now,
    }));
    if (targetUc) {
      onAddUseCase(targetCat, targetUc);
    }
    onBulkImport(created);
    setBatchModalOpen(false);
    onNotify(
      `Added ${created.length} supplier(s)${targetUc ? ` to "${targetUc}"` : ''} — synced with Expenses dropdowns.`
    );
  };

  const handleDownloadTemplate = () => {
    const catLabel =
      selectedCategory === 'all'
        ? undefined
        : allCategories.find((c) => c.id === selectedCategory)?.label;
    downloadAdminContactsTemplate({
      categoryLabel: catLabel,
      useCase: selectedUseCase ?? undefined,
      existingContacts: filteredContacts.length > 0 ? filteredContacts : undefined,
      extraCategories: customCategories,
    });
    onNotify(
      selectedUseCase
        ? `Downloaded template for "${selectedUseCase}" group.`
        : 'Downloaded Admin Suppliers Excel template.'
    );
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const sheetRows = await readSpreadsheetRows(file);
      const parsed = parseAdminContactsSpreadsheet(
        sheetRows,
        selectedCategory === 'all' ? 'suppliers' : selectedCategory,
        activeScope,
        customCategories,
        selectedUseCase ?? ''
      );
      if (parsed.length === 0) {
        onNotify('No valid supplier or contact rows found in file.');
        return;
      }
      // Register any imported use cases so they appear cleanly inside drill-down
      parsed.forEach((c) => {
        tokenizeItems(c.itemsSupplied).forEach((tok) => onAddUseCase(c.category, tok));
      });
      onBulkImport(parsed);
      onNotify(
        `Imported ${parsed.length} supplier(s)${selectedUseCase ? ` into "${selectedUseCase}"` : ''} from ${file.name}.`
      );
    } catch {
      onNotify('Failed to read spreadsheet. Upload a valid .xlsx, .xls, or .csv file.');
    }
  };

  const handleExportExcel = () => {
    const catLabel =
      selectedCategory === 'all'
        ? 'Welfare Suppliers'
        : allCategories.find((c) => c.id === selectedCategory)?.label ?? selectedCategory;
    const fname = `Suppliers_${selectedCategory}${selectedUseCase ? '_' + selectedUseCase.replace(/\s+/g, '_') : ''}.xlsx`;
    exportAdminContactsExcel(
      filteredContacts,
      fname,
      customCategories,
      expenseOnlySuppliersForSelection,
      catLabel
    );
    const total = filteredContacts.length + expenseOnlySuppliersForSelection.length;
    onNotify(`Exported ${total} supplier(s) to Excel (.xlsx).`);
  };

  const handleExportCsv = () => {
    const catLabel =
      selectedCategory === 'all'
        ? 'Welfare Suppliers'
        : allCategories.find((c) => c.id === selectedCategory)?.label ?? selectedCategory;
    const csv = exportAdminContactsCsv(
      filteredContacts,
      customCategories,
      expenseOnlySuppliersForSelection,
      catLabel
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Admin_Suppliers_${selectedCategory}${selectedUseCase ? '_' + selectedUseCase.replace(/\s+/g, '_') : ''}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    const total = filteredContacts.length + expenseOnlySuppliersForSelection.length;
    onNotify(`Exported ${total} supplier(s) to CSV.`);
  };

  const handleCopyPhone = (phone: string) => {
    if (!phone) return;
    navigator.clipboard?.writeText(phone).then(
      () => onNotify(`Copied ${phone} to clipboard.`),
      () => onNotify(`Phone: ${phone}`)
    );
  };

  const activeCategoryMeta =
    selectedCategory === 'all'
      ? null
      : allCategories.find((c) => c.id === selectedCategory) ?? null;

  const modalUseCaseSuggestions = useMemo(() => {
    const set = new Set<string>([
      ...(DEFAULT_USE_CASES_BY_CATEGORY[draft.category] ?? []),
      ...(customUseCasesByCategory[draft.category] ?? []),
    ]);
    return Array.from(set);
  }, [draft.category, customUseCasesByCategory]);

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleUploadExcel}
        className="hidden"
      />

      {/* Top Action Header + Category Grid */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0f1e36] dark:text-[#c4f934]">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setSelectedUseCase(null);
                }}
                className="hover:underline"
              >
                Admin Master Directory
              </button>
              {activeCategoryMeta && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setSelectedUseCase(null)}
                    className="hover:underline"
                  >
                    {activeCategoryMeta.label}
                  </button>
                </>
              )}
              {selectedUseCase && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                  <span>{selectedUseCase}</span>
                </>
              )}
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-[#0f1e36] dark:text-white">
              {selectedUseCase
                ? `${selectedUseCase} — Suppliers`
                : activeCategoryMeta
                  ? `${activeCategoryMeta.label} — Use Cases & Suppliers`
                  : `All Admin Vendors & Contacts (${orgLabel})`}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {selectedUseCase
                ? `Showing directory suppliers and synced Expense records for "${selectedUseCase}".`
                : activeCategoryMeta
                  ? 'Click any Use Case card below to view its suppliers and synced expense totals.'
                  : 'Click a category card to drill into its Use Cases, then click a Use Case to view its Suppliers.'}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Template (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c4f934] px-3 py-2 text-xs font-semibold text-[#0f1e36] hover:brightness-95 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload Excel / CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f1e36] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1a2f52] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Contact</span>
            </button>
          </div>
        </div>

        {/* Category Cards Grid + '+ New Category' Inline Creator */}
        <div className="no-print mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setSelectedUseCase(null);
            }}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
              selectedCategory === 'all'
                ? 'border-[#0f1e36] bg-[#0f1e36] text-white dark:border-[#c4f934] dark:bg-[#c4f934] dark:text-[#0f1e36]'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
            }`}
          >
            <div className="min-w-0">
              <div className="truncate text-xs font-bold">All Categories</div>
              <div
                className={`text-[10px] ${
                  selectedCategory === 'all'
                    ? 'text-slate-200 dark:text-[#0f1e36]/80'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Full directory
              </div>
            </div>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-[#c4f934] text-[#0f1e36] dark:bg-[#0f1e36] dark:text-[#c4f934]'
                  : 'bg-white text-[#0f1e36] dark:bg-slate-900 dark:text-white'
              }`}
            >
              {countsByCategory.all ?? 0}
            </span>
          </button>

          {allCategories.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id] ?? FolderPlus;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setSelectedUseCase(null);
                }}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-[#0f1e36] bg-[#0f1e36] text-white dark:border-[#c4f934] dark:bg-[#c4f934] dark:text-[#0f1e36]'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? 'text-[#c4f934] dark:text-[#0f1e36]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold leading-tight line-clamp-2">
                    {cat.label}
                  </span>
                </div>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                    active
                      ? 'bg-[#c4f934] text-[#0f1e36] dark:bg-[#0f1e36] dark:text-[#c4f934]'
                      : 'bg-white text-[#0f1e36] dark:bg-slate-900 dark:text-white'
                  }`}
                >
                  {countsByCategory[cat.id] ?? 0}
                </span>
              </button>
            );
          })}

          {/* Inline '+' New Category Card */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-900">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0f1e36] dark:text-white">New Category</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Add custom group</div>
            </div>
            <InlineAddOptionButton
              title="Add New Category"
              placeholder="e.g. Machinery Service"
              buttonSize="sm"
              onAdd={(label) => {
                const newId = onAddCategory(label);
                setSelectedCategory(newId);
                setSelectedUseCase(null);
              }}
            />
          </div>
        </div>
      </div>

      {/* ─── DRILL-DOWN STEP 1: USE CASES INSIDE SELECTED CATEGORY (Image 2 & 3) ─── */}
      {selectedCategory !== 'all' && activeCategoryMeta && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#0f1e36] dark:text-[#c4f934]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0f1e36] dark:text-white">
                Use Cases in {activeCategoryMeta.label} ({useCasesForCategory.length})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {selectedUseCase && (
                <button
                  type="button"
                  onClick={() => setSelectedUseCase(null)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Show All Use Cases
                </button>
              )}
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Add Use Case</span>
                <InlineAddOptionButton
                  title={`Add Use Case to ${activeCategoryMeta.label}`}
                  placeholder="e.g. Tea & Biscuits"
                  buttonSize="sm"
                  onAdd={(uc) => {
                    onAddUseCase(selectedCategory, uc);
                    setSelectedUseCase(uc);
                  }}
                />
              </div>
              {onJumpToExpenses && (
                <button
                  type="button"
                  onClick={onJumpToExpenses}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-[#0f1e36] hover:bg-[#c4f934] dark:bg-slate-800 dark:text-[#c4f934] dark:hover:text-[#0f1e36]"
                >
                  <span>Expenses Module</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {useCasesForCategory.map((uc) => {
              const active = selectedUseCase === uc.label;
              return (
                <button
                  key={uc.label}
                  type="button"
                  onClick={() => setSelectedUseCase((prev) => (prev === uc.label ? null : uc.label))}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[#0f1e36] bg-[#0f1e36] text-white shadow-xs dark:border-[#c4f934] dark:bg-[#c4f934] dark:text-[#0f1e36]'
                      : 'border-slate-200 bg-slate-50/70 text-[#0f1e36] hover:border-[#0f1e36]/40 hover:bg-white dark:border-slate-700 dark:bg-slate-800/50 dark:text-white'
                  }`}
                >
                  <div className="text-xs font-bold leading-snug">{uc.label}</div>
                  <div className="mt-2 flex items-center justify-between gap-1 text-[10px] tabular-nums">
                    <span className={active ? 'text-slate-300 dark:text-[#0f1e36]/80' : 'text-slate-500 dark:text-slate-400'}>
                      {uc.supplierCount} {uc.supplierCount === 1 ? 'supplier' : 'suppliers'}
                    </span>
                    {uc.expenseTotal > 0 && (
                      <span
                        className={`font-mono font-bold ${
                          active ? 'text-[#c4f934] dark:text-[#0f1e36]' : 'text-[#d95f49]'
                        }`}
                      >
                        {formatCompactINR(uc.expenseTotal)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── SELECTED USE CASE GROUP ACTION BAR (Multi-Supplier + Group Export/Import) ─── */}
      {selectedUseCase && activeCategoryMeta && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0f1e36]/15 bg-[#0f1e36] px-5 py-3.5 text-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#c4f934]">
              {activeCategoryMeta.label} · Active Group
            </div>
            <div className="text-sm font-bold leading-snug">
              {selectedUseCase}{' '}
              <span className="font-mono text-xs font-medium text-slate-300 tabular-nums">
                ({filteredContacts.length + expenseOnlySuppliersForSelection.length} supplier
                {filteredContacts.length + expenseOnlySuppliersForSelection.length === 1 ? '' : 's'})
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAddModal(selectedCategory === 'all' ? 'welfare' : selectedCategory, selectedUseCase)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Supplier</span>
            </button>
            <button
              type="button"
              onClick={openBatchModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c4f934] px-3 py-2 text-xs font-bold text-[#0f1e36] hover:brightness-95 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
              <span>Add Multiple Suppliers</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Group Template</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Group</span>
            </button>
          </div>
        </div>
      )}

      {/* Search Bar + Count */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search supplier, contact person, phone, GST, or item..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f1e36] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          Showing {filteredContacts.length + expenseOnlySuppliersForSelection.length} supplier(s)
          {selectedUseCase ? ` for "${selectedUseCase}"` : ''}
        </div>
      </div>

      {/* Cards Grid or Empty State */}
      {filteredContacts.length === 0 && expenseOnlySuppliersForSelection.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f3f6fb] text-[#0f1e36] dark:bg-slate-800 dark:text-[#c4f934]">
            {(() => {
              const Icon = activeCategoryMeta ? CATEGORY_ICONS[activeCategoryMeta.id] ?? FolderPlus : Package;
              return <Icon className="h-6 w-6" aria-hidden="true" />;
            })()}
          </div>
          <h3 className="mt-4 text-sm font-bold text-[#0f1e36] dark:text-white">
            No suppliers found{selectedUseCase ? ` for "${selectedUseCase}"` : activeCategoryMeta ? ` in ${activeCategoryMeta.label}` : ''}
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Add a supplier now — it will automatically appear inside the Expenses dropdowns for this use case.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0f1e36] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-[#c4f934] hover:bg-[#1a2f52]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Supplier{selectedUseCase ? ` for ${selectedUseCase}` : ''}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredContacts.map((c) => {
            const catMeta = allCategories.find((x) => x.id === c.category);
            const Icon = CATEGORY_ICONS[c.category] ?? FolderPlus;
            const supExpense = expenseStats.bySupplier.get(c.name.trim().toLowerCase());

            return (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f3f6fb] text-[#0f1e36] dark:bg-slate-800 dark:text-[#c4f934]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold leading-snug text-[#0f1e36] dark:text-white">
                          {c.name}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="rounded-md bg-[#e4f9b0] px-2 py-0.5 font-semibold text-[#13200b]">
                            {catMeta?.shortLabel ?? c.category}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {getBranchBadge(c.branch)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="no-print flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        aria-label={`Edit ${c.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0f1e36] dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(c.id);
                          onNotify(`Removed ${c.name}.`);
                        }}
                        aria-label={`Delete ${c.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {supExpense && supExpense.total > 0 && (
                    <div className="mt-3 flex items-center justify-between rounded-xl border border-orange-200/70 bg-orange-50/70 px-3 py-2 text-xs dark:border-orange-900/50 dark:bg-orange-950/30">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Expenses Logged ({supExpense.count})
                      </span>
                      <span className="font-mono font-bold text-[#d95f49] tabular-nums">
                        {formatINR(supExpense.total, false)}
                      </span>
                    </div>
                  )}

                  <div className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    {c.contactPerson && (
                      <div className="font-medium text-slate-800 dark:text-slate-100">
                        Contact: {c.contactPerson}
                      </div>
                    )}

                    {c.phone && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                        <a
                          href={`tel:${c.phone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-2 font-mono font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]"
                        >
                          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{c.phone}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyPhone(c.phone)}
                          aria-label={`Copy ${c.phone}`}
                          className="no-print text-slate-400 hover:text-[#0f1e36] dark:hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {c.email && (
                      <a
                        href={`mailto:${c.email}`}
                        className="flex items-center gap-2 break-all text-xs text-slate-600 hover:text-[#0f1e36] hover:underline dark:text-slate-300 dark:hover:text-white"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span>{c.email}</span>
                      </a>
                    )}

                    {c.itemsSupplied && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Use Case / Supplies:{' '}
                        </span>
                        {c.itemsSupplied}
                      </div>
                    )}

                    {c.address && (
                      <div className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{c.address}</span>
                      </div>
                    )}
                  </div>
                </div>

                {(c.gstNo || c.notes) && (
                  <div className="mt-4 space-y-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {c.gstNo && (
                      <div className="font-mono">
                        GST: <span className="font-semibold text-slate-700 dark:text-slate-200">{c.gstNo}</span>
                      </div>
                    )}
                    {c.notes && <div className="italic">{c.notes}</div>}
                  </div>
                )}
              </div>
            );
          })}

          {/* Synced Suppliers coming directly from the Expenses Module */}
          {expenseOnlySuppliersForSelection.map((expSup) => (
            <div
              key={`exp-${expSup.name}`}
              className="flex flex-col justify-between rounded-2xl border border-orange-200/80 bg-orange-50/40 p-5 dark:border-orange-900/40 dark:bg-orange-950/20"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0f1e36] dark:text-white">{expSup.name}</h3>
                    <span className="mt-1 inline-block rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-[#d95f49] border border-orange-200">
                      From Expenses Module
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-bold text-[#d95f49] tabular-nums">
                      {formatINR(expSup.total, false)}
                    </div>
                    <div className="text-[10px] text-slate-500">{expSup.count} voucher(s)</div>
                  </div>
                </div>
                <div className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold">Use Cases:</span> {expSup.useCases.join(', ')}
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setDraft({
                      category: selectedCategory === 'all' ? 'welfare' : selectedCategory,
                      branch: activeScope,
                      name: expSup.name,
                      contactPerson: '',
                      phone: '',
                      altPhone: '',
                      email: '',
                      address: '',
                      gstNo: '',
                      itemsSupplied: expSup.useCases.join(', '),
                      notes: 'Imported from Expenses ledger',
                    });
                    setModalOpen(true);
                  }}
                  className="rounded-lg bg-[#0f1e36] px-3 py-1.5 text-[11px] font-semibold text-[#c4f934]"
                >
                  + Save Contact Details
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── ADD / EDIT CONTACT MODAL WITH '+' DROPDOWN CREATORS (Image 4) ─── */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 id="admin-modal-title" className="text-base font-semibold text-[#0f1e36] dark:text-white">
                {editing ? 'Edit Supplier / Contact' : 'Add Supplier / Contact'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 px-6 py-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <select
                      value={draft.category}
                      onChange={(e) =>
                        setDraft({ ...draft, category: e.target.value as AdminCategoryId })
                      }
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      {allCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    <InlineAddOptionButton
                      title="Add New Category"
                      placeholder="e.g. Machinery Service"
                      onAdd={(label) => {
                        const id = onAddCategory(label);
                        setDraft((prev) => ({ ...prev, category: id }));
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Branch Scope / Organization
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <select
                      value={draft.branch}
                      onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      {branchOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <InlineAddOptionButton
                      title="Add Organization"
                      placeholder="e.g. SVJ Unit-3"
                      onAdd={(label) => {
                        const id = onAddOrganization(label);
                        setDraft((prev) => ({ ...prev, branch: id }));
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Supplier / Store Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="e.g. Sri Murugan Tea Stall"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={draft.contactPerson}
                    onChange={(e) => setDraft({ ...draft, contactPerson: e.target.value })}
                    placeholder="e.g. Mr. Rajesh"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={draft.phone}
                    onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                    placeholder="e.g. 98400 12345"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Alternate Phone
                  </label>
                  <input
                    type="tel"
                    value={draft.altPhone}
                    onChange={(e) => setDraft({ ...draft, altPhone: e.target.value })}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    placeholder="vendor@example.com"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    GST Number
                  </label>
                  <input
                    type="text"
                    value={draft.gstNo}
                    onChange={(e) => setDraft({ ...draft, gstNo: e.target.value })}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Items / Services Supplied (Use Case)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Pick use case"
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const existing = tokenizeItems(draft.itemsSupplied);
                        if (!existing.some((x) => x.toLowerCase() === val.toLowerCase())) {
                          setDraft((prev) => ({
                            ...prev,
                            itemsSupplied: [...existing, val].join(', '),
                          }));
                        }
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <option value="">+ Pick use case…</option>
                      {modalUseCaseSuggestions.map((uc) => (
                        <option key={uc} value={uc}>
                          {uc}
                        </option>
                      ))}
                    </select>
                    <InlineAddOptionButton
                      title="Add New Use Case"
                      placeholder="e.g. Tea & Coffee"
                      buttonSize="sm"
                      onAdd={(uc) => {
                        onAddUseCase(draft.category, uc);
                        const existing = tokenizeItems(draft.itemsSupplied);
                        if (!existing.some((x) => x.toLowerCase() === uc.toLowerCase())) {
                          setDraft((prev) => ({
                            ...prev,
                            itemsSupplied: [...existing, uc].join(', '),
                          }));
                        }
                      }}
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={draft.itemsSupplied}
                  onChange={(e) => setDraft({ ...draft, itemsSupplied: e.target.value })}
                  placeholder="e.g. Tea & Snacks, Gas Cylinder, Canteen Food..."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Address / Location
                </label>
                <input
                  type="text"
                  value={draft.address}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  placeholder="Street, area, city"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes / Payment Terms
                </label>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Credit days, festival order lead time, etc."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                {!editing && (
                  <button
                    type="button"
                    onClick={() => saveSingleDraft(true)}
                    className="rounded-xl border border-[#0f1e36] bg-white px-4 py-2 text-xs font-semibold text-[#0f1e36] hover:bg-slate-50 dark:border-[#c4f934] dark:bg-slate-800 dark:text-[#c4f934]"
                  >
                    Save &amp; Add Another
                  </button>
                )}
                <button
                  type="submit"
                  className="rounded-xl bg-[#0f1e36] px-4 py-2 text-xs font-semibold text-[#c4f934] hover:bg-[#1a2f52]"
                >
                  {editing ? 'Save Changes' : 'Add Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── BATCH MULTI-SUPPLIER MODAL FOR ACTIVE USE CASE GROUP ─── */}
      {batchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-supplier-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h2 id="batch-supplier-title" className="text-base font-bold text-[#0f1e36] dark:text-white">
                  Add Multiple Suppliers — {selectedUseCase || activeCategoryMeta?.label || 'Directory'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Category: {activeCategoryMeta?.label ?? 'Welfare Suppliers'}
                  {selectedUseCase ? ` · Group: ${selectedUseCase}` : ''} — All saved suppliers sync automatically with Expenses dropdowns.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveBatch} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="space-y-3">
                  {batchRows.map((row, idx) => (
                    <div
                      key={row.key}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/40"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Supplier #{idx + 1}
                        </span>
                        {batchRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setBatchRows((prev) => prev.filter((item) => item.key !== row.key))
                            }
                            aria-label={`Remove row ${idx + 1}`}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, name: e.target.value } : x))
                            )
                          }
                          placeholder="Supplier Name *"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <input
                          type="text"
                          value={row.contactPerson}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) =>
                                x.key === row.key ? { ...x, contactPerson: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Contact Person"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <input
                          type="tel"
                          value={row.phone}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, phone: e.target.value } : x))
                            )
                          }
                          placeholder="Phone Number"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <select
                          value={row.branch}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, branch: e.target.value } : x))
                            )
                          }
                          aria-label={`Branch for row ${idx + 1}`}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        >
                          {branchOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={row.gstNo}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, gstNo: e.target.value } : x))
                            )
                          }
                          placeholder="GST No (Optional)"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <input
                          type="email"
                          value={row.email}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, email: e.target.value } : x))
                            )
                          }
                          placeholder="Email (Optional)"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <input
                          type="text"
                          value={row.address}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, address: e.target.value } : x))
                            )
                          }
                          placeholder="Address / Area"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <input
                          type="text"
                          value={row.notes}
                          onChange={(e) =>
                            setBatchRows((prev) =>
                              prev.map((x) => (x.key === row.key ? { ...x, notes: e.target.value } : x))
                            )
                          }
                          placeholder="Notes / Terms"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setBatchRows((prev) => [...prev, makeBatchRow(activeScope)])}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-4 py-2 text-xs font-semibold text-[#0f1e36] hover:border-[#0f1e36] hover:bg-slate-50 dark:border-slate-600 dark:text-white"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Another Row</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
                <div className="text-xs text-slate-500 tabular-nums">
                  {batchRows.filter((r) => r.name.trim()).length} ready to save
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBatchModalOpen(false)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#0f1e36] px-5 py-2 text-xs font-bold text-[#c4f934] hover:bg-[#1a2f52]"
                  >
                    Save All Suppliers
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
