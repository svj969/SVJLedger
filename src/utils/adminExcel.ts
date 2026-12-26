import * as XLSX from 'xlsx';
import { AdminCategoryId, AdminContact } from '../types/salary';

export const ADMIN_CATEGORIES: Array<{
  id: AdminCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'suppliers',
    label: 'Suppliers',
    shortLabel: 'Suppliers',
    description: 'General & industrial raw material vendors',
  },
  {
    id: 'uniforms',
    label: 'Uniforms',
    shortLabel: 'Uniforms',
    description: 'Staff & worker uniform tailoring and supply',
  },
  {
    id: 'ppe',
    label: 'PPE Suppliers',
    shortLabel: 'PPE',
    description: 'Safety shoes, helmets, gloves & welding gear',
  },
  {
    id: 'transports',
    label: 'Transports',
    shortLabel: 'Transports',
    description: 'Logistics, freight, goods auto & staff travel',
  },
  {
    id: 'welfare',
    label: 'Welfare Suppliers',
    shortLabel: 'Welfare',
    description: 'Water, tea, snacks, medical & staff welfare',
  },
  {
    id: 'maintenance',
    label: 'Office Maintenance',
    shortLabel: 'Maintenance',
    description: 'Electrical, plumbing, AC, housekeeping & repair',
  },
  {
    id: 'stores',
    label: 'Contact Details Stores',
    shortLabel: 'Stores',
    description: 'Hardware, consumables, fasteners & tooling contacts',
  },
  {
    id: 'festival',
    label: 'Festival Time Purchase Suppliers',
    shortLabel: 'Festival',
    description: 'Diwali sweets, Pongal hampers & seasonal bulk orders',
  },
  {
    id: 'diary-gifts',
    label: 'Diary & Gifts',
    shortLabel: 'Diary & Gifts',
    description: 'Corporate diaries, calendars & employee gift vendors',
  },
];

export const DEFAULT_USE_CASES_BY_CATEGORY: Record<string, string[]> = {
  welfare: [
    'Canteen Food',
    'Gas Cylinder',
    'Tea & Snacks',
    'Groceries',
    'Vegetables & Fruits',
    'Milk & Dairy',
    'Drinking Water',
    'Kitchen Maintenance',
    'Packaging & Supplies',
    'Welfare Allowance',
  ],
  suppliers: [
    'Raw Material Supply',
    'Sheet Metal & Steel',
    'Welding Consumables',
    'Industrial Gases',
    'Cutting Nozzles & Lenses',
  ],
  uniforms: [
    'Worker Uniforms',
    'Staff Shirts',
    'Aprons & Coats',
    'Tailoring & Stitching',
  ],
  ppe: [
    'Safety Shoes',
    'Welding Gloves & Masks',
    'Safety Helmets',
    'Ear Plugs & Goggles',
    'First Aid Kit',
  ],
  transports: [
    'Goods Transport / Freight',
    'Staff Van / Bus',
    'Diesel / Fuel',
    'Courier & Parcel',
    'Loading & Unloading',
  ],
  maintenance: [
    'Electrical Work',
    'Plumbing & Water',
    'AC & Cooling Service',
    'Housekeeping & Cleaning',
    'Civil & Painting',
  ],
  stores: [
    'Hardware & Fasteners',
    'Cutting Tools',
    'Stationery & Printing',
    'Packing Tape & Cartons',
    'Lubricants & Oils',
  ],
  festival: [
    'Diwali Sweets & Bonus',
    'Pongal Hampers',
    'Pooja & Celebration Items',
    'Annual Day / Events',
  ],
  'diary-gifts': [
    'Corporate Diaries',
    'Wall & Desk Calendars',
    'Client Gift Boxes',
    'Trophies & Mementos',
  ],
};

function matchCategory(
  raw: string,
  fallback: AdminCategoryId,
  customCategories: Array<{ id: string; label: string }> = []
): AdminCategoryId {
  const s = raw.toLowerCase().trim();
  if (!s) return fallback;
  const customHit = customCategories.find(
    (c) => c.id.toLowerCase() === s || c.label.toLowerCase() === s || c.label.toLowerCase().includes(s)
  );
  if (customHit) return customHit.id;
  if (s.includes('uniform')) return 'uniforms';
  if (s.includes('ppe') || s.includes('safety')) return 'ppe';
  if (s.includes('transport') || s.includes('logistic') || s.includes('freight') || s.includes('bus')) {
    return 'transports';
  }
  if (s.includes('welfare') || s.includes('water') || s.includes('snack') || s.includes('tea') || s.includes('canteen') || s.includes('gas')) {
    return 'welfare';
  }
  if (s.includes('maint') || s.includes('house') || s.includes('repair') || s.includes('plumb')) {
    return 'maintenance';
  }
  if (s.includes('store') || s.includes('hardware') || s.includes('tool')) return 'stores';
  if (s.includes('festival') || s.includes('diwali') || s.includes('pongal') || s.includes('sweet')) {
    return 'festival';
  }
  if (s.includes('diary') || s.includes('gift') || s.includes('calendar') || s.includes('dailry')) {
    return 'diary-gifts';
  }
  if (s.includes('supp') || s.includes('vendor')) return 'suppliers';
  return fallback;
}

function matchBranch(raw: string, fallback: string): string {
  const s = raw.toLowerCase().trim();
  if (!s) return fallback;
  if (s.includes('jayam')) return 'jayam';
  if (s.includes('svj')) return 'svj';
  if (s.includes('group') || s.includes('both') || s.includes('all')) return 'group';
  return raw.trim();
}

export function downloadAdminContactsTemplate(options?: {
  categoryLabel?: string;
  useCase?: string;
  existingContacts?: AdminContact[];
  extraCategories?: Array<{ id: string; label: string }>;
}) {
  const headers = [
    'Category',
    'Branch (Group/Jayam/SVJ)',
    'Supplier / Store Name',
    'Contact Person',
    'Phone Number',
    'Alt Phone',
    'Email',
    'Use Case / Items Supplied',
    'GST No',
    'Address',
    'Notes',
  ];
  const allCats = [...ADMIN_CATEGORIES, ...(options?.extraCategories ?? [])];
  const getCatLabel = (id: AdminCategoryId) => allCats.find((c) => c.id === id)?.label ?? id;
  const catLabel = options?.categoryLabel || 'Welfare Suppliers';
  const useCaseLabel = options?.useCase || 'Tea & Snacks';

  const rows: string[][] = [headers];

  if (options?.existingContacts && options.existingContacts.length > 0) {
    options.existingContacts.forEach((c) => {
      rows.push([
        getCatLabel(c.category),
        c.branch === 'group' ? 'Group' : c.branch === 'jayam' ? 'Jayam' : c.branch === 'svj' ? 'SVJ' : c.branch,
        c.name,
        c.contactPerson,
        c.phone,
        c.altPhone ?? '',
        c.email ?? '',
        c.itemsSupplied || useCaseLabel,
        c.gstNo ?? '',
        c.address ?? '',
        c.notes ?? '',
      ]);
    });
  } else {
    rows.push([
      catLabel,
      'Group',
      `${useCaseLabel} Supplier 1 (Sample)`,
      'Mr. Rajesh',
      '98400 12345',
      '',
      '',
      useCaseLabel,
      '',
      'Avadi, Chennai',
      'Monthly bill cycle',
    ]);
    rows.push([
      catLabel,
      'SVJ',
      `${useCaseLabel} Supplier 2 (Sample)`,
      'Mr. Kumar',
      '98400 67890',
      '',
      '',
      useCaseLabel,
      '',
      'Ambattur, Chennai',
      'Backup vendor',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, Math.min(28, h.length + 2)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Admin_Suppliers');
  const suffix = options?.useCase
    ? `_${options.useCase.replace(/[^a-zA-Z0-9]+/g, '_')}`
    : options?.categoryLabel
    ? `_${options.categoryLabel.replace(/[^a-zA-Z0-9]+/g, '_')}`
    : '';
  XLSX.writeFile(wb, `Admin_Suppliers_Template${suffix}.xlsx`);
}

export function exportAdminContactsExcel(
  contacts: AdminContact[],
  filename: string,
  extraCategories: Array<{ id: string; label: string }> = [],
  expenseOnlyRows: Array<{ name: string; useCases: string[]; total: number; count: number }> = [],
  defaultCategoryLabel = 'Welfare Suppliers'
) {
  const allCats = [...ADMIN_CATEGORIES, ...extraCategories];
  const catLabel = (id: AdminCategoryId) =>
    allCats.find((c) => c.id === id)?.label ?? id;
  const headers = [
    'Category',
    'Branch',
    'Supplier / Store Name',
    'Contact Person',
    'Phone Number',
    'Alt Phone',
    'Email',
    'Use Case / Items Supplied',
    'GST No',
    'Address',
    'Notes',
  ];
  const rows: string[][] = [headers];
  contacts.forEach((c) => {
    rows.push([
      catLabel(c.category),
      c.branch === 'group' ? 'Group' : c.branch === 'jayam' ? 'Jayam' : c.branch === 'svj' ? 'SVJ' : c.branch,
      c.name,
      c.contactPerson,
      c.phone,
      c.altPhone ?? '',
      c.email ?? '',
      c.itemsSupplied ?? '',
      c.gstNo ?? '',
      c.address ?? '',
      c.notes ?? '',
    ]);
  });
  expenseOnlyRows.forEach((e) => {
    rows.push([
      defaultCategoryLabel,
      'Group',
      e.name,
      '',
      '',
      '',
      '',
      e.useCases.join(', '),
      '',
      '',
      `From Expenses (${e.count} vouchers, Rs ${e.total})`,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, Math.min(28, h.length + 2)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Suppliers');
  XLSX.writeFile(wb, filename);
}

export function exportAdminContactsCsv(
  contacts: AdminContact[],
  extraCategories: Array<{ id: string; label: string }> = [],
  expenseOnlyRows: Array<{ name: string; useCases: string[]; total: number; count: number }> = [],
  defaultCategoryLabel = 'Welfare Suppliers'
): string {
  const allCats = [...ADMIN_CATEGORIES, ...extraCategories];
  const catLabel = (id: AdminCategoryId) =>
    allCats.find((c) => c.id === id)?.label ?? id;
  const escape = (v: string | undefined) => {
    const str = (v ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const header = [
    'Category',
    'Branch',
    'Supplier / Store Name',
    'Contact Person',
    'Phone',
    'Alt Phone',
    'Email',
    'Use Case / Items Supplied',
    'GST No',
    'Address',
    'Notes',
  ].join(',');

  const lines = contacts.map((c) =>
    [
      escape(catLabel(c.category)),
      escape(c.branch === 'group' ? 'Group' : c.branch === 'jayam' ? 'Jayam' : c.branch === 'svj' ? 'SVJ' : c.branch),
      escape(c.name),
      escape(c.contactPerson),
      escape(c.phone),
      escape(c.altPhone),
      escape(c.email),
      escape(c.itemsSupplied),
      escape(c.gstNo),
      escape(c.address),
      escape(c.notes),
    ].join(',')
  );

  expenseOnlyRows.forEach((e) => {
    lines.push(
      [
        escape(defaultCategoryLabel),
        escape('Group'),
        escape(e.name),
        escape(''),
        escape(''),
        escape(''),
        escape(''),
        escape(e.useCases.join(', ')),
        escape(''),
        escape(''),
        escape(`From Expenses (${e.count} vouchers, Rs ${e.total})`),
      ].join(',')
    );
  });

  return [header, ...lines].join('\r\n');
}

export function parseAdminContactsSpreadsheet(
  rows: unknown[][],
  defaultCategory: AdminCategoryId,
  defaultBranch: string,
  customCategories: Array<{ id: string; label: string }> = [],
  defaultUseCase = ''
): AdminContact[] {
  if (rows.length === 0) return [];

  // Find header row within first 10 rows
  let headerIdx = -1;
  let colMap = {
    category: -1,
    branch: -1,
    name: -1,
    person: -1,
    phone: -1,
    altPhone: -1,
    email: -1,
    items: -1,
    gst: -1,
    address: -1,
    notes: -1,
  };

  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const row = rows[i].map((cell) => String(cell ?? '').toLowerCase().trim());
    const nameCol = row.findIndex(
      (h) =>
        h.includes('supplier') ||
        h.includes('vendor') ||
        h.includes('company') ||
        h.includes('store') ||
        h === 'name'
    );
    const phoneCol = row.findIndex(
      (h) => (h.includes('phone') || h.includes('mobile') || h.includes('contact no')) && !h.includes('alt')
    );
    if (nameCol !== -1 || phoneCol !== -1) {
      headerIdx = i;
      colMap = {
        category: row.findIndex((h) => h.includes('cat') || h.includes('type') || h.includes('dept')),
        branch: row.findIndex((h) => h.includes('branch') || h.includes('unit') || h.includes('org')),
        name: nameCol,
        person: row.findIndex((h) => h.includes('person') || h.includes('owner') || h === 'contact'),
        phone: phoneCol,
        altPhone: row.findIndex((h) => h.includes('alt')),
        email: row.findIndex((h) => h.includes('mail')),
        items: row.findIndex(
          (h) =>
            h.includes('use case') ||
            h.includes('usecase') ||
            h.includes('item') ||
            h.includes('product') ||
            h.includes('material') ||
            h.includes('service')
        ),
        gst: row.findIndex((h) => h.includes('gst')),
        address: row.findIndex((h) => h.includes('addr') || h.includes('loc')),
        notes: row.findIndex((h) => h.includes('note') || h.includes('remark')),
      };
      break;
    }
  }

  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 0;
  const now = new Date().toISOString();
  const parsed: AdminContact[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');

    const rawName = colMap.name >= 0 ? cell(colMap.name) : String(r[0] ?? '').trim();
    const rawPhone = colMap.phone >= 0 ? cell(colMap.phone) : String(r[1] ?? '').trim();
    if (!rawName && !rawPhone) continue;

    const rawItems = cell(colMap.items);
    const itemsSupplied = rawItems || defaultUseCase;

    parsed.push({
      id: `adm-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      category: matchCategory(cell(colMap.category), defaultCategory, customCategories),
      branch: matchBranch(cell(colMap.branch), defaultBranch),
      name: rawName || 'Unnamed Supplier',
      contactPerson: cell(colMap.person),
      phone: rawPhone,
      altPhone: cell(colMap.altPhone),
      email: cell(colMap.email),
      itemsSupplied,
      gstNo: cell(colMap.gst),
      address: cell(colMap.address),
      notes: cell(colMap.notes),
      updatedAt: now,
    });
  }

  return parsed;
}
