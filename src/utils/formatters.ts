import {
  AccommodationItem,
  BranchData,
  CanteenCreditEntry,
  CanteenUnitId,
  CompanyId,
  ComputedMonthRow,
  EbBillsByFy,
  EbConsumer,
  MonthEntry,
  TSalaryMode,
} from '../types/salary';

export const FISCAL_MONTH_LABELS: Record<string, string[]> = {
  'FY 25-26': [
    'Apr-25', 'May-25', 'Jun-25', 'Jul-25', 'Aug-25', 'Sep-25',
    'Oct-25', 'Nov-25', 'Dec-25', 'Jan-26', 'Feb-26', 'Mar-26',
  ],
  'FY 26-27': [
    'Apr-26', 'May-26', 'Jun-26', 'Jul-26', 'Aug-26', 'Sep-26',
    'Oct-26', 'Nov-26', 'Dec-26', 'Jan-27', 'Feb-27', 'Mar-27',
  ],
  'FY 27-28': [
    'Apr-27', 'May-27', 'Jun-27', 'Jul-27', 'Aug-27', 'Sep-27',
    'Oct-27', 'Nov-27', 'Dec-27', 'Jan-28', 'Feb-28', 'Mar-28',
  ],
};

export const COMPANY_META: Record<CompanyId, { name: string; shortName: string; branchLabel: string }> = {
  jayam: {
    name: 'Jayam Engineering',
    shortName: 'Jayam',
    branchLabel: 'Branch 1',
  },
  svj: {
    name: 'SVJ Lasertech',
    shortName: 'SVJ',
    branchLabel: 'Branch 2',
  },
};

export const CANTEEN_UNITS: Record<
  CanteenUnitId,
  { id: CanteenUnitId; label: string; shortLabel: string; branchId: CompanyId; description: string }
> = {
  'svj-1': {
    id: 'svj-1',
    label: 'SVJ-1 (Main Unit Canteen)',
    shortLabel: 'SVJ-1',
    branchId: 'svj',
    description: 'Staff & Workers Welfare credit vouchers (JV/21 – JV/838)',
  },
  'svj-2': {
    id: 'svj-2',
    label: 'SVJ Unit-2 Canteen',
    shortLabel: 'SVJ Unit-2',
    branchId: 'svj',
    description: 'Staff & Workers Welfare credit vouchers (JV/23 – JV/836)',
  },
  'jayam-1': {
    id: 'jayam-1',
    label: 'Jayam Branch-1 Canteen',
    shortLabel: 'Jayam-1',
    branchId: 'jayam',
    description: 'Branch 1 Staff & Workers Welfare canteen credit expenses',
  },
};

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatINR(value: number, showDecimals = true): string {
  if (!Number.isFinite(value)) return '₹ 0.00';
  return showDecimals ? inrFormatter.format(value) : inrWholeFormatter.format(value);
}

export function formatCompactINR(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '₹0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10_000_000) {
    return `${sign}₹${(abs / 10_000_000).toFixed(2)}Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(0)}K`;
  }
  return `${sign}₹${abs.toFixed(0)}`;
}

export function calcSafePct(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  if (!Number.isFinite(numerator)) return 0;
  return (numerator / denominator) * 100;
}

export function formatPct(pct: number | null, decimals = 2): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  return `${pct.toFixed(decimals)}%`;
}

export function buildGoogleMapsLink(location: string, explicitUrl?: string): string {
  const trimmed = (explicitUrl ?? '').trim();
  if (trimmed && (trimmed.startsWith('http://') || trimmed.startsWith('https://'))) {
    return trimmed;
  }
  const query = encodeURIComponent(`${location} Avadi Chennai Tamil Nadu`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function computeMonthRow(entry: MonthEntry, mode: TSalaryMode): ComputedMonthRow {
  const categorySum =
    entry.staffSalary +
    entry.bihariSalary +
    entry.bengaliSalary +
    entry.rssFabrication;
  const tSalary = mode === 'auto' ? categorySum : entry.tSalaryManual;
  const netSalary = tSalary + entry.dSalary;

  return {
    ...entry,
    tSalary,
    netSalary,
    staffPct: calcSafePct(entry.staffSalary, entry.turnover),
    bihariPct: calcSafePct(entry.bihariSalary, entry.turnover),
    bengaliPct: calcSafePct(entry.bengaliSalary, entry.turnover),
    rssPct: calcSafePct(entry.rssFabrication, entry.turnover),
    tSalaryPct: calcSafePct(tSalary, entry.turnover),
    dSalaryPct: calcSafePct(entry.dSalary, entry.turnover),
    netSalaryPct: calcSafePct(netSalary, entry.turnover),
  };
}

export function computeGrandTotals(rows: ComputedMonthRow[]): ComputedMonthRow {
  const sums = rows.reduce(
    (acc, row) => ({
      turnover: acc.turnover + row.turnover,
      staffSalary: acc.staffSalary + row.staffSalary,
      bihariSalary: acc.bihariSalary + row.bihariSalary,
      bengaliSalary: acc.bengaliSalary + row.bengaliSalary,
      rssFabrication: acc.rssFabrication + row.rssFabrication,
      tSalaryManual: acc.tSalaryManual + row.tSalaryManual,
      tSalary: acc.tSalary + row.tSalary,
      dSalary: acc.dSalary + row.dSalary,
      netSalary: acc.netSalary + row.netSalary,
    }),
    {
      turnover: 0,
      staffSalary: 0,
      bihariSalary: 0,
      bengaliSalary: 0,
      rssFabrication: 0,
      tSalaryManual: 0,
      tSalary: 0,
      dSalary: 0,
      netSalary: 0,
    }
  );

  return {
    id: 'grand-total',
    month: 'Grand Total',
    ...sums,
    staffPct: calcSafePct(sums.staffSalary, sums.turnover),
    bihariPct: calcSafePct(sums.bihariSalary, sums.turnover),
    bengaliPct: calcSafePct(sums.bengaliSalary, sums.turnover),
    rssPct: calcSafePct(sums.rssFabrication, sums.turnover),
    tSalaryPct: calcSafePct(sums.tSalary, sums.turnover),
    dSalaryPct: calcSafePct(sums.dSalary, sums.turnover),
    netSalaryPct: calcSafePct(sums.netSalary, sums.turnover),
  };
}

export function mergeBranchMonthEntries(
  fy: string,
  jayamRows: MonthEntry[],
  svjRows: MonthEntry[]
): MonthEntry[] {
  const labels = FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'];
  const jMap = new Map(jayamRows.map((r) => [r.month, r]));
  const sMap = new Map(svjRows.map((r) => [r.month, r]));
  return labels.map((label) => {
    const j = jMap.get(label);
    const s = sMap.get(label);
    return {
      id: `group-${fy}-${label}`,
      month: label,
      turnover: (j?.turnover ?? 0) + (s?.turnover ?? 0),
      staffSalary: (j?.staffSalary ?? 0) + (s?.staffSalary ?? 0),
      bihariSalary: (j?.bihariSalary ?? 0) + (s?.bihariSalary ?? 0),
      bengaliSalary: (j?.bengaliSalary ?? 0) + (s?.bengaliSalary ?? 0),
      rssFabrication: (j?.rssFabrication ?? 0) + (s?.rssFabrication ?? 0),
      tSalaryManual: (j?.tSalaryManual ?? 0) + (s?.tSalaryManual ?? 0),
      dSalary: (j?.dSalary ?? 0) + (s?.dSalary ?? 0),
    };
  });
}

export function createBlankFyRows(fy: string, prefix = ''): MonthEntry[] {
  const labels = FISCAL_MONTH_LABELS[fy] ?? FISCAL_MONTH_LABELS['FY 26-27'];
  return labels.map((label) => ({
    id: `${prefix}${fy}-${label}`,
    month: label,
    turnover: 0,
    staffSalary: 0,
    bihariSalary: 0,
    bengaliSalary: 0,
    rssFabrication: 0,
    tSalaryManual: 0,
    dSalary: 0,
  }));
}

export function createInitialFy2627Rows(): MonthEntry[] {
  const seed: Array<Partial<MonthEntry> & { month: string }> = [
    {
      month: 'Apr-26',
      turnover: 1000000,
      staffSalary: 72000,
      bihariSalary: 54000,
      bengaliSalary: 44000,
      rssFabrication: 30000,
      tSalaryManual: 200000,
      dSalary: 120000,
    },
    {
      month: 'May-26',
      turnover: 1180000,
      staffSalary: 74500,
      bihariSalary: 58000,
      bengaliSalary: 46500,
      rssFabrication: 34000,
      tSalaryManual: 213000,
      dSalary: 120000,
    },
    {
      month: 'Jun-26',
      turnover: 1340000,
      staffSalary: 76000,
      bihariSalary: 61500,
      bengaliSalary: 49000,
      rssFabrication: 38500,
      tSalaryManual: 225000,
      dSalary: 125000,
    },
    {
      month: 'Jul-26',
      turnover: 1260000,
      staffSalary: 76000,
      bihariSalary: 59000,
      bengaliSalary: 47500,
      rssFabrication: 35500,
      tSalaryManual: 218000,
      dSalary: 125000,
    },
    {
      month: 'Aug-26',
      turnover: 1490000,
      staffSalary: 78500,
      bihariSalary: 64000,
      bengaliSalary: 51000,
      rssFabrication: 42500,
      tSalaryManual: 236000,
      dSalary: 130000,
    },
    {
      month: 'Sep-26',
      turnover: 1560000,
      staffSalary: 81000,
      bihariSalary: 66000,
      bengaliSalary: 53000,
      rssFabrication: 46000,
      tSalaryManual: 246000,
      dSalary: 130000,
    },
    {
      month: 'Oct-26',
      turnover: 1720000,
      staffSalary: 84000,
      bihariSalary: 71000,
      bengaliSalary: 56000,
      rssFabrication: 52000,
      tSalaryManual: 263000,
      dSalary: 135000,
    },
    {
      month: 'Nov-26',
      turnover: 1410000,
      staffSalary: 82000,
      bihariSalary: 62500,
      bengaliSalary: 50500,
      rssFabrication: 41000,
      tSalaryManual: 236000,
      dSalary: 135000,
    },
    {
      month: 'Dec-26',
      turnover: 1650000,
      staffSalary: 84500,
      bihariSalary: 68500,
      bengaliSalary: 54500,
      rssFabrication: 49500,
      tSalaryManual: 257000,
      dSalary: 135000,
    },
    { month: 'Jan-27' },
    { month: 'Feb-27' },
    { month: 'Mar-27' },
  ];

  return seed.map((item) => ({
    id: `FY 26-27-${item.month}`,
    month: item.month,
    turnover: item.turnover ?? 0,
    staffSalary: item.staffSalary ?? 0,
    bihariSalary: item.bihariSalary ?? 0,
    bengaliSalary: item.bengaliSalary ?? 0,
    rssFabrication: item.rssFabrication ?? 0,
    tSalaryManual: item.tSalaryManual ?? 0,
    dSalary: item.dSalary ?? 0,
  }));
}

export function createSheetTemplateFy2627Rows(): MonthEntry[] {
  const labels = FISCAL_MONTH_LABELS['FY 26-27'];
  return labels.map((month) => {
    if (month === 'Apr-26') {
      return {
        id: `FY 26-27-${month}`,
        month,
        turnover: 1000000,
        staffSalary: 200000,
        bihariSalary: 200000,
        bengaliSalary: 200000,
        rssFabrication: 200000,
        tSalaryManual: 200000,
        dSalary: 200000,
      };
    }
    if (month === 'May-26') {
      return {
        id: `FY 26-27-${month}`,
        month,
        turnover: 1000000,
        staffSalary: 10000,
        bihariSalary: 10000,
        bengaliSalary: 10000,
        rssFabrication: 10000,
        tSalaryManual: 10000,
        dSalary: 10000,
      };
    }
    return {
      id: `FY 26-27-${month}`,
      month,
      turnover: 0,
      staffSalary: 0,
      bihariSalary: 0,
      bengaliSalary: 0,
      rssFabrication: 0,
      tSalaryManual: 0,
      dSalary: 0,
    };
  });
}

export const DEFAULT_ACCOMMODATION_IMAGES: Record<string, string> = {
  'acc-1': '/src/assets/images/acc_arrikamedu_1797597444922.jpg',
  'acc-2': '/src/assets/images/acc_veltech_backside_1797597446779.jpg',
  'acc-3': '/src/assets/images/acc_veltech_mainroad_a_1797597448034.jpg',
  'acc-4': '/src/assets/images/acc_coffee_mug_1797597446436.jpg',
  'acc-5': '/src/assets/images/acc_veltech_mainroad_b_1797597448309.jpg',
};

export function createInitialAccommodations(): AccommodationItem[] {
  return [
    {
      id: 'acc-1',
      location: 'ARRIKAMEDU',
      ownerName: 'MR.PRAKASH',
      contactNumber: '9445745552',
      advance: 120000,
      rent: 23500,
      roomsCount: 3,
      imageUrl: DEFAULT_ACCOMMODATION_IMAGES['acc-1'],
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Arrikamedu+Vellanur+Avadi+Chennai',
    },
    {
      id: 'acc-2',
      location: 'SVJ VELTECH BACK SIDE',
      ownerName: 'MR.RAJENDRAN',
      contactNumber: '9840904197',
      advance: 30000,
      rent: 12500,
      roomsCount: 2,
      imageUrl: DEFAULT_ACCOMMODATION_IMAGES['acc-2'],
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Vel+Tech+University+Avadi+Chennai',
    },
    {
      id: 'acc-3',
      location: 'NEAR VELTECH MAIN ROAD',
      ownerName: 'MRS.GOMATHI',
      contactNumber: '9841342192',
      advance: 30000,
      rent: 9500,
      roomsCount: 3,
      imageUrl: DEFAULT_ACCOMMODATION_IMAGES['acc-3'],
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Vel+Tech+Main+Road+Avadi+Chennai',
    },
    {
      id: 'acc-4',
      location: 'COFFEE MUG',
      ownerName: 'MRS.SUMITHA',
      contactNumber: '7904475964',
      advance: 20000,
      rent: 5500,
      roomsCount: 1,
      imageUrl: DEFAULT_ACCOMMODATION_IMAGES['acc-4'],
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Vel+Tech+Road+Avadi+Chennai',
    },
    {
      id: 'acc-5',
      location: 'NEAR VELTECH MAIN ROAD',
      ownerName: 'MRS.SANTHI',
      contactNumber: '9789872478',
      advance: 50000,
      rent: 15000,
      roomsCount: 2,
      imageUrl: DEFAULT_ACCOMMODATION_IMAGES['acc-5'],
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Vel+Tech+Main+Road+Avadi+Chennai',
    },
  ];
}

export function createInitialEbConsumers(): EbConsumer[] {
  return [
    {
      id: 'eb-1',
      serviceNumber: '90540102271',
      location: 'SVJ Lasertech — Laser Unit',
      plotNo: 'Plot No. 16, S.No. 61/2A1A1',
      address: 'Vellanoor Industrial Estate, Vellanur, Avadi',
    },
    {
      id: 'eb-2',
      serviceNumber: '90540102283',
      location: 'SVJ Lasertech — Weld Unit',
      plotNo: 'Plot No. 16, S.No. 61/2A1A1',
      address: 'Vellanoor Industrial Estate, Vellanur, Avadi',
    },
    {
      id: 'eb-3',
      serviceNumber: '90540102824',
      location: 'Warehouse — Machine Power',
      plotNo: 'Sf No. 58/58A1A Part',
      address: 'Gurunanak Nagar, Vellanur, Avadi',
    },
    {
      id: 'eb-4',
      serviceNumber: '90540102823',
      location: 'Warehouse — Welding Line',
      plotNo: 'Sur. No. 58/58A1A Part',
      address: 'Vellanoor Industrial Estate, Vellanur, Avadi',
    },
    {
      id: 'eb-5',
      serviceNumber: '94530055605',
      location: 'A. Thivakar — SVJ Paintshop 1',
      plotNo: 'Plot No. 23 & 24, S.No. 172/1A1A1',
      address: 'Arjunan Nagar, Kattur, Pandeswaram, Avadi',
    },
    {
      id: 'eb-6',
      serviceNumber: '94530055641',
      location: 'A. Thivakar — SVJ Paintshop 2',
      plotNo: 'Plot No. 23 & 24, S.No. 172/1A1A1',
      address: 'Arjuna Nagar, Kattoor, Pandeswaram, Avadi',
    },
    {
      id: 'eb-7',
      serviceNumber: '94530055667',
      location: 'A. Thivakar — Paintshop Extension',
      plotNo: 'Plot No. 33 & 34, S.No. 172/7',
      address: 'Arjuna Nagar, Kattoor, Pandeswaram, Avadi',
    },
    {
      id: 'eb-8',
      serviceNumber: '94530056612',
      location: 'B. Yuvaraj — New Paintshop',
      plotNo: 'Plot No. 30, Sur. No. 172/4A',
      address: 'Sri Arjuna Nagar, Kattur, Vellanur, Avadi',
    },
  ];
}

export function createInitialEbBills(): EbBillsByFy {
  const fy2627: Record<string, Record<string, number>> = {
    'Apr-26': {
      'eb-1': 24500, 'eb-2': 11200, 'eb-3': 8400, 'eb-4': 5900,
      'eb-5': 3600, 'eb-6': 2900, 'eb-7': 2100, 'eb-8': 2400,
    },
    'May-26': {
      'eb-1': 26800, 'eb-2': 12100, 'eb-3': 9100, 'eb-4': 6400,
      'eb-5': 3900, 'eb-6': 3100, 'eb-7': 2300, 'eb-8': 2700,
    },
    'Jun-26': {
      'eb-1': 28900, 'eb-2': 13400, 'eb-3': 9800, 'eb-4': 6800,
      'eb-5': 4200, 'eb-6': 3400, 'eb-7': 2450, 'eb-8': 2950,
    },
    'Jul-26': {
      'eb-1': 27200, 'eb-2': 12800, 'eb-3': 9200, 'eb-4': 6300,
      'eb-5': 3800, 'eb-6': 3050, 'eb-7': 2200, 'eb-8': 2650,
    },
    'Aug-26': {
      'eb-1': 31200, 'eb-2': 14200, 'eb-3': 10600, 'eb-4': 7400,
      'eb-5': 4400, 'eb-6': 3500, 'eb-7': 2600, 'eb-8': 3100,
    },
    'Sep-26': {
      'eb-1': 32400, 'eb-2': 14900, 'eb-3': 11100, 'eb-4': 7700,
      'eb-5': 4600, 'eb-6': 3700, 'eb-7': 2750, 'eb-8': 3250,
    },
    'Oct-26': {
      'eb-1': 34800, 'eb-2': 15800, 'eb-3': 11900, 'eb-4': 8200,
      'eb-5': 4950, 'eb-6': 3900, 'eb-7': 2900, 'eb-8': 3450,
    },
    'Nov-26': {
      'eb-1': 29500, 'eb-2': 13600, 'eb-3': 9900, 'eb-4': 6900,
      'eb-5': 4100, 'eb-6': 3300, 'eb-7': 2400, 'eb-8': 2800,
    },
    'Dec-26': {
      'eb-1': 33100, 'eb-2': 15200, 'eb-3': 11400, 'eb-4': 7900,
      'eb-5': 4700, 'eb-6': 3750, 'eb-7': 2800, 'eb-8': 3350,
    },
  };

  return {
    'FY 25-26': {},
    'FY 26-27': fy2627,
    'FY 27-28': {},
  };
}

/**
 * Exact credit-only expense vouchers extracted from SVJ-1 (Image 3) and SVJ Unit-2 (Image 4).
 * Opening balances (₹1,04,623 for SVJ-1 and ₹12,890 for SVJ Unit-2) are tracked separately
 * so only current-year Staff & Workers Welfare credit expenses are counted in monthly totals.
 */
export function createInitialSvjCanteenCreditsFy2627(): CanteenCreditEntry[] {
  return [
    // SVJ-1 (Main Unit) — Image 3 Credits Only (Sum = ₹8,82,221.00)
    {
      id: 'cn-svj1-1',
      unitId: 'svj-1',
      date: '30-Apr-26',
      month: 'Apr-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/21/26-27',
      creditAmount: 93660,
    },
    {
      id: 'cn-svj1-2',
      unitId: 'svj-1',
      date: '30-Apr-26',
      month: 'Apr-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/22/26-27',
      creditAmount: 39630,
    },
    {
      id: 'cn-svj1-3',
      unitId: 'svj-1',
      date: '31-May-26',
      month: 'May-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/110/26-27',
      creditAmount: 92110,
    },
    {
      id: 'cn-svj1-4',
      unitId: 'svj-1',
      date: '30-Jun-26',
      month: 'Jun-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/221/26-27',
      creditAmount: 92397,
    },
    {
      id: 'cn-svj1-5',
      unitId: 'svj-1',
      date: '31-Jul-26',
      month: 'Jul-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/336/26-27',
      creditAmount: 120592,
    },
    {
      id: 'cn-svj1-6',
      unitId: 'svj-1',
      date: '31-Aug-26',
      month: 'Aug-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/443/26-27',
      creditAmount: 122240,
    },
    {
      id: 'cn-svj1-7',
      unitId: 'svj-1',
      date: '30-Sep-26',
      month: 'Sep-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/529/26-27',
      creditAmount: 108103,
    },
    {
      id: 'cn-svj1-8',
      unitId: 'svj-1',
      date: '31-Oct-26',
      month: 'Oct-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/707/26-27',
      creditAmount: 101094,
    },
    {
      id: 'cn-svj1-9',
      unitId: 'svj-1',
      date: '30-Nov-26',
      month: 'Nov-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/838/26-27',
      creditAmount: 112395,
    },

    // SVJ Unit-2 — Image 4 Credits Only (Sum = ₹1,76,374.00)
    {
      id: 'cn-svj2-1',
      unitId: 'svj-2',
      date: '30-Apr-26',
      month: 'Apr-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/23/26-27',
      creditAmount: 42500,
    },
    {
      id: 'cn-svj2-2',
      unitId: 'svj-2',
      date: '31-May-26',
      month: 'May-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/113/26-27',
      creditAmount: 13220,
    },
    {
      id: 'cn-svj2-3',
      unitId: 'svj-2',
      date: '30-Jun-26',
      month: 'Jun-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/226/26-27',
      creditAmount: 21740,
    },
    {
      id: 'cn-svj2-4',
      unitId: 'svj-2',
      date: '31-Jul-26',
      month: 'Jul-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/341/26-27',
      creditAmount: 16474,
    },
    {
      id: 'cn-svj2-5',
      unitId: 'svj-2',
      date: '31-Aug-26',
      month: 'Aug-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/450/26-27',
      creditAmount: 21520,
    },
    {
      id: 'cn-svj2-6',
      unitId: 'svj-2',
      date: '30-Sep-26',
      month: 'Sep-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/543/26-27',
      creditAmount: 16200,
    },
    {
      id: 'cn-svj2-7',
      unitId: 'svj-2',
      date: '31-Oct-26',
      month: 'Oct-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/713/26-27',
      creditAmount: 23900,
    },
    {
      id: 'cn-svj2-8',
      unitId: 'svj-2',
      date: '30-Nov-26',
      month: 'Nov-26',
      particulars: 'STAFF & WORKERS - WELFARE',
      voucherType: 'Journal',
      voucherNo: 'JV/836/26-27',
      creditAmount: 20820,
    },
  ];
}

export function createInitialSvjBranch(): BranchData {
  return {
    id: 'svj',
    name: COMPANY_META.svj.name,
    branchLabel: COMPANY_META.svj.branchLabel,
    years: {
      'FY 25-26': createBlankFyRows('FY 25-26', 'svj-'),
      'FY 26-27': createInitialFy2627Rows(),
      'FY 27-28': createBlankFyRows('FY 27-28', 'svj-'),
    },
    accommodations: createInitialAccommodations(),
    ebConsumers: createInitialEbConsumers(),
    ebBills: createInitialEbBills(),
    canteenEntries: {
      'FY 25-26': [],
      'FY 26-27': createInitialSvjCanteenCreditsFy2627(),
      'FY 27-28': [],
    },
    canteenOpeningBalances: {
      'svj-1': 104623,
      'svj-2': 12890,
    },
  };
}

export function createInitialJayamBranch(): BranchData {
  return {
    id: 'jayam',
    name: COMPANY_META.jayam.name,
    branchLabel: COMPANY_META.jayam.branchLabel,
    years: {
      'FY 25-26': createBlankFyRows('FY 25-26', 'jayam-'),
      'FY 26-27': createBlankFyRows('FY 26-27', 'jayam-'),
      'FY 27-28': createBlankFyRows('FY 27-28', 'jayam-'),
    },
    accommodations: [],
    ebConsumers: [],
    ebBills: {
      'FY 25-26': {},
      'FY 26-27': {},
      'FY 27-28': {},
    },
    canteenEntries: {
      'FY 25-26': [],
      'FY 26-27': [],
      'FY 27-28': [],
    },
    canteenOpeningBalances: {
      'jayam-1': 0,
    },
  };
}

export function exportRowsToCsv(
  label: string,
  fy: string,
  rows: ComputedMonthRow[],
  grandTotal: ComputedMonthRow
): string {
  const headers = [
    'Month',
    'Monthly Turnover (INR)',
    'Staff Salary (INR)',
    'Staff %',
    'Bihari Salary (INR)',
    'Bihari %',
    'Bengali Salary (INR)',
    'Bengali %',
    'RSS Fabrication (INR)',
    'RSS %',
    'T.Salary (INR)',
    'T.Salary %',
    'D.Salary (INR)',
    'D.Salary %',
    'Net Salary (INR)',
    'Net Salary %',
  ];

  const toLine = (r: ComputedMonthRow) =>
    [
      r.month,
      r.turnover.toFixed(2),
      r.staffSalary.toFixed(2),
      r.staffPct !== null ? `${r.staffPct.toFixed(2)}%` : '0.00%',
      r.bihariSalary.toFixed(2),
      r.bihariPct !== null ? `${r.bihariPct.toFixed(2)}%` : '0.00%',
      r.bengaliSalary.toFixed(2),
      r.bengaliPct !== null ? `${r.bengaliPct.toFixed(2)}%` : '0.00%',
      r.rssFabrication.toFixed(2),
      r.rssPct !== null ? `${r.rssPct.toFixed(2)}%` : '0.00%',
      r.tSalary.toFixed(2),
      r.tSalaryPct !== null ? `${r.tSalaryPct.toFixed(2)}%` : '0.00%',
      r.dSalary.toFixed(2),
      r.dSalaryPct !== null ? `${r.dSalaryPct.toFixed(2)}%` : '0.00%',
      r.netSalary.toFixed(2),
      r.netSalaryPct !== null ? `${r.netSalaryPct.toFixed(2)}%` : '0.00%',
    ].join(',');

  return [
    `${label} - Salary % Details - Month Wise - ${fy}`,
    headers.join(','),
    ...rows.map(toLine),
    toLine(grandTotal),
  ].join('\n');
}

export function exportAccommodationsToCsv(label: string, items: AccommodationItem[]): string {
  const headers = [
    'S.No',
    'Accommodation Location',
    'Accommodation Owner Name',
    'Contact Number',
    'Advance (INR)',
    'Rent (INR)',
    'Rooms Count',
    'Per Room Rent (INR)',
    'Google Maps Link',
  ];
  const totalAdv = items.reduce((s, i) => s + i.advance, 0);
  const totalRent = items.reduce((s, i) => s + i.rent, 0);
  const totalRooms = items.reduce((s, i) => s + i.roomsCount, 0);

  const lines = items.map((item, idx) => {
    const perRoom = item.roomsCount > 0 ? item.rent / item.roomsCount : 0;
    return [
      idx + 1,
      `"${item.location}"`,
      `"${item.ownerName}"`,
      item.contactNumber,
      item.advance.toFixed(2),
      item.rent.toFixed(2),
      item.roomsCount,
      perRoom.toFixed(2),
      `"${buildGoogleMapsLink(item.location, item.mapUrl)}"`,
    ].join(',');
  });

  lines.push(
    [
      'Total',
      '',
      '',
      '',
      totalAdv.toFixed(2),
      totalRent.toFixed(2),
      totalRooms,
      totalRooms > 0 ? (totalRent / totalRooms).toFixed(2) : '0.00',
      '',
    ].join(',')
  );

  return [`${label} - Staff Accommodation Rent & Advance Details`, headers.join(','), ...lines].join('\n');
}

export function exportEbMonthlyToCsv(
  label: string,
  fy: string,
  months: MonthEntry[],
  consumers: EbConsumer[],
  billsForFy: Record<string, Record<string, number>>
): string {
  const headers = [
    'Month',
    'Monthly Turnover (INR)',
    ...consumers.map((c) => `"${c.location} | Service: ${c.serviceNumber} | ${c.plotNo} | ${c.address}"`),
    'Total EB Charges (INR)',
    'EB Charges % of Turnover',
  ];

  let grandTurnover = 0;
  let grandEb = 0;
  const consumerTotals: Record<string, number> = {};

  const lines = months.map((m) => {
    const monthBills = billsForFy[m.month] ?? {};
    let monthTotalEb = 0;
    const consumerCols = consumers.map((c) => {
      const val = monthBills[c.id] ?? 0;
      monthTotalEb += val;
      consumerTotals[c.id] = (consumerTotals[c.id] ?? 0) + val;
      return val.toFixed(2);
    });
    grandTurnover += m.turnover;
    grandEb += monthTotalEb;
    const pct = calcSafePct(monthTotalEb, m.turnover);

    return [
      m.month,
      m.turnover.toFixed(2),
      ...consumerCols,
      monthTotalEb.toFixed(2),
      pct !== null ? `${pct.toFixed(2)}%` : '0.00%',
    ].join(',');
  });

  const grandPct = calcSafePct(grandEb, grandTurnover);
  lines.push(
    [
      'Grand Total',
      grandTurnover.toFixed(2),
      ...consumers.map((c) => (consumerTotals[c.id] ?? 0).toFixed(2)),
      grandEb.toFixed(2),
      grandPct !== null ? `${grandPct.toFixed(2)}%` : '0.00%',
    ].join(',')
  );

  return [`${label} - Month-Wise Turnover vs EB Charges % - ${fy}`, headers.join(','), ...lines].join('\n');
}

export function exportCanteenToCsv(
  label: string,
  fy: string,
  entries: CanteenCreditEntry[]
): string {
  const headers = [
    'Unit',
    'Date',
    'Month',
    'Use Case',
    'Supplier Name',
    'Particulars',
    'Voucher Type',
    'Voucher No',
    'Credit Expense Amount (INR)',
  ];
  const lines = entries.map((e) =>
    [
      `"${CANTEEN_UNITS[e.unitId]?.label ?? e.unitId}"`,
      `"${e.date}"`,
      e.month,
      `"${(e.useCase || 'Canteen Food').replace(/"/g, '""')}"`,
      `"${(e.supplierName || 'Unspecified Supplier').replace(/"/g, '""')}"`,
      `"${e.particulars.replace(/"/g, '""')}"`,
      `"${e.voucherType}"`,
      `"${e.voucherNo}"`,
      e.creditAmount.toFixed(2),
    ].join(',')
  );
  const total = entries.reduce((s, e) => s + e.creditAmount, 0);
  lines.push(['Total Credits', '', '', '', '', '', '', '', total.toFixed(2)].join(','));
  return [`${label} - Expense Segregation & Supplier Report - ${fy}`, headers.join(','), ...lines].join('\n');
}

export function parseCsvToMonthEntries(csvText: string, fy: string, prefix = ''): MonthEntry[] {
  const cleanNum = (raw: string | undefined): number => {
    if (!raw) return 0;
    const stripped = raw.replace(/[₹,\s"]/g, '').trim();
    const num = Number(stripped);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  };

  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const baseRows = createBlankFyRows(fy, prefix);
  const byMonth = new Map<string, MonthEntry>(
    baseRows.map((r) => [r.month.toLowerCase(), { ...r }])
  );

  for (const line of lines) {
    const cells = line.includes('\t')
      ? line.split('\t')
      : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);

    const firstCell = (cells[0] ?? '').replace(/["']/g, '').trim().toLowerCase();
    if (
      !firstCell ||
      firstCell === 'month' ||
      firstCell.includes('grand total') ||
      firstCell.includes('svj lasertech') ||
      firstCell.includes('jayam')
    ) {
      continue;
    }

    const match = byMonth.get(firstCell);
    if (!match) continue;

    if (cells.length >= 13) {
      match.turnover = cleanNum(cells[1]);
      match.staffSalary = cleanNum(cells[2]);
      match.bihariSalary = cleanNum(cells[4]);
      match.bengaliSalary = cleanNum(cells[6]);
      match.rssFabrication = cleanNum(cells[8]);
      match.tSalaryManual = cleanNum(cells[10]);
      match.dSalary = cleanNum(cells[12]);
    } else if (cells.length >= 6) {
      match.turnover = cleanNum(cells[1]);
      match.staffSalary = cleanNum(cells[2]);
      match.bihariSalary = cleanNum(cells[3]);
      match.bengaliSalary = cleanNum(cells[4]);
      match.rssFabrication = cleanNum(cells[5]);
      match.tSalaryManual =
        cells.length >= 8
          ? cleanNum(cells[6])
          : match.staffSalary + match.bihariSalary + match.bengaliSalary + match.rssFabrication;
      match.dSalary = cells.length >= 8 ? cleanNum(cells[7]) : cleanNum(cells[6]);
    }
  }

  return baseRows.map((r) => byMonth.get(r.month.toLowerCase()) ?? r);
}

const MONTH_ABBRS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function deriveFyMonthFromDate(dateStr: string, fallbackFy: string): string | null {
  const cleaned = dateStr.trim();
  const labels = FISCAL_MONTH_LABELS[fallbackFy] ?? FISCAL_MONTH_LABELS['FY 26-27'];
  const directMatch = labels.find((l) => l.toLowerCase() === cleaned.toLowerCase());
  if (directMatch) return directMatch;

  // Match Tally date format like "30-Apr-26" or "1-May-2026"
  const m1 = cleaned.match(/(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s]?(\d{2,4})?/);
  if (m1) {
    const abbr = m1[2].slice(0, 3).toLowerCase();
    const matchedLabel = labels.find((l) => l.toLowerCase().startsWith(abbr));
    if (matchedLabel) return matchedLabel;
  }

  // Match numeric date format like "30/04/2026" or "2026-04-30"
  const mIso = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (mIso) {
    const idx = Number(mIso[2]) - 1;
    if (idx >= 0 && idx < 12) {
      const abbr = MONTH_ABBRS[idx].toLowerCase();
      return labels.find((l) => l.toLowerCase().startsWith(abbr)) ?? null;
    }
  }
  const mDmy = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (mDmy) {
    const idx = Number(mDmy[2]) - 1;
    if (idx >= 0 && idx < 12) {
      const abbr = MONTH_ABBRS[idx].toLowerCase();
      return labels.find((l) => l.toLowerCase().startsWith(abbr)) ?? null;
    }
  }

  // Match bare month name like "Apr", "April", "May 2026"
  const mWord = cleaned.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i);
  if (mWord) {
    const abbr = mWord[1].slice(0, 3).toLowerCase();
    return labels.find((l) => l.toLowerCase().startsWith(abbr)) ?? null;
  }

  return null;
}
