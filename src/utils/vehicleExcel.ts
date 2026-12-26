import * as XLSX from 'xlsx';
import { CustomOrganizationUnit, VehicleGroup, VehicleRecord } from '../types/salary';

export const VEHICLE_TEMPLATE_HEADERS = [
  'Vehicle Group (Company/MD)',
  'Organization / Branch',
  'Reg No',
  'Model / Name',
  'Vehicle Type',
  'Fuel Type',
  'Year',
  'Color',
  'GPS Location Name',
  'GPS Latitude',
  'GPS Longitude',
  'GPS Device ID / IMEI',
  'GPS SIM Number',
  'GPS Provider',
  'Live Tracker / Maps URL',
  'Insurance Provider',
  'Insurance Policy No',
  'Insurance Valid From (YYYY-MM-DD)',
  'Insurance Expiry Date (YYYY-MM-DD)',
  'Insurance Premium (INR)',
  'Insurance IDV (INR)',
  'Insurance Notes',
  'PUC No',
  'PUC Testing Centre',
  'PUC Valid From (YYYY-MM-DD)',
  'PUC Expiry Date (YYYY-MM-DD)',
  'PUC Notes',
  'FC No',
  'FC RTO Office',
  'FC Valid From (YYYY-MM-DD)',
  'FC Expiry Date (YYYY-MM-DD)',
  'FC Notes',
  'Road Tax Receipt No',
  'Road Tax RTO / Type',
  'Road Tax Valid From (YYYY-MM-DD)',
  'Road Tax Expiry Date (YYYY-MM-DD)',
  'Road Tax Amount (INR)',
  'Road Tax Notes',
  'Driver Name',
  'Driver Phone',
  'Driver License No',
  'Driver License Expiry (YYYY-MM-DD)',
  'Driver Address',
  'Driver Notes',
  'Vehicle Notes',
];

function normalizeDateCell(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const mon = dmy[2].padStart(2, '0');
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${mon}-${day}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return s;
}

function parseNum(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function matchVehicleGroup(raw: string): VehicleGroup {
  const s = raw.toLowerCase().trim();
  if (s.includes('md') || s.includes('director') || s.includes('personal')) return 'md';
  return 'company';
}

function matchOrgId(
  raw: string,
  fallback: string,
  customOrganizations: CustomOrganizationUnit[]
): string {
  const s = raw.toLowerCase().trim();
  if (!s) return fallback;
  const custom = customOrganizations.find(
    (o) =>
      o.id.toLowerCase() === s ||
      o.label.toLowerCase() === s ||
      o.shortLabel.toLowerCase() === s ||
      o.label.toLowerCase().includes(s)
  );
  if (custom) return custom.id;
  if (s.includes('jayam')) return 'jayam';
  if (s.includes('svj')) return 'svj';
  if (s.includes('group') || s.includes('both') || s.includes('all')) return 'group';
  return raw.trim();
}

function getOrgExportLabel(id: string, customOrganizations: CustomOrganizationUnit[]): string {
  if (id === 'group') return 'Group';
  if (id === 'jayam') return 'Jayam (Branch 1)';
  if (id === 'svj') return 'SVJ Lasertech (Branch 2)';
  return customOrganizations.find((o) => o.id === id)?.label ?? id;
}

export function downloadVehicleTemplate(existingVehicles: VehicleRecord[] = [], customOrganizations: CustomOrganizationUnit[] = []) {
  const rows: (string | number)[][] = [VEHICLE_TEMPLATE_HEADERS];
  if (existingVehicles.length > 0) {
    existingVehicles.forEach((v) => {
      rows.push(vehicleToRowArray(v, customOrganizations));
    });
  } else {
    rows.push([
      'MD Vehicle',
      'SVJ Lasertech (Branch 2)',
      'TN 12 AB 1234',
      'Toyota Innova Crysta',
      'SUV',
      'Diesel',
      '2024',
      'Silver',
      'Avadi Plant',
      '13.1143',
      '80.1098',
      'GPS-86420105999',
      '98400 00000',
      'FleetTrack',
      '',
      'ICICI Lombard',
      'POL-2026-001',
      '2026-01-01',
      '2027-01-01',
      45000,
      1800000,
      'Zero Dep Comprehensive',
      'PUC-2026-77',
      'Avadi Emission Centre',
      '2026-06-01',
      '2027-05-31',
      '',
      'FC-TN12-2026',
      'Avadi RTO',
      '2026-01-01',
      '2028-01-01',
      '',
      'RT-88991',
      'Life Time / Annual',
      '2026-01-01',
      '2027-01-01',
      12500,
      '',
      'Mr. Kumar',
      '98400 12345',
      'TN12 20180012345',
      '2030-05-15',
      'Avadi, Chennai',
      '',
      'Sample row — replace or add more rows below',
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = VEHICLE_TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(16, Math.min(28, h.length + 2)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Vehicles_All_Details');
  XLSX.writeFile(wb, 'HR_Ledger_Vehicle_Tracker_Template.xlsx');
}

function vehicleToRowArray(
  v: VehicleRecord,
  customOrganizations: CustomOrganizationUnit[]
): (string | number)[] {
  return [
    v.group === 'md' ? 'MD Vehicle' : 'Company Vehicle',
    getOrgExportLabel(v.organization, customOrganizations),
    v.regNo,
    v.model,
    v.vehicleType,
    v.fuelType,
    v.year ?? '',
    v.color ?? '',
    v.gps?.locationName ?? '',
    v.gps?.latitude ?? '',
    v.gps?.longitude ?? '',
    v.gps?.deviceId ?? '',
    v.gps?.simNumber ?? '',
    v.gps?.provider ?? '',
    v.gps?.mapUrl ?? '',
    v.insurance.provider ?? '',
    v.insurance.number ?? '',
    v.insurance.validFrom ?? '',
    v.insurance.expiryDate ?? '',
    v.insurance.amount ?? 0,
    v.insurance.idv ?? 0,
    v.insurance.notes ?? '',
    v.puc.number ?? '',
    v.puc.provider ?? '',
    v.puc.validFrom ?? '',
    v.puc.expiryDate ?? '',
    v.puc.notes ?? '',
    v.fc.number ?? '',
    v.fc.provider ?? '',
    v.fc.validFrom ?? '',
    v.fc.expiryDate ?? '',
    v.fc.notes ?? '',
    v.roadTax.number ?? '',
    v.roadTax.provider ?? '',
    v.roadTax.validFrom ?? '',
    v.roadTax.expiryDate ?? '',
    v.roadTax.amount ?? 0,
    v.roadTax.notes ?? '',
    v.driver.name ?? '',
    v.driver.phone ?? '',
    v.driver.licenseNo ?? '',
    v.driver.licenseExpiry ?? '',
    v.driver.address ?? '',
    v.driver.notes ?? '',
    v.notes ?? '',
  ];
}

export function exportVehiclesToExcel(
  vehicles: VehicleRecord[],
  customOrganizations: CustomOrganizationUnit[]
) {
  const header = [...VEHICLE_TEMPLATE_HEADERS, 'Pending Challans Count', 'Pending Challans Amount (INR)', 'Total Challans Logged'];
  const rows: (string | number)[][] = [header];
  const challanRows: (string | number)[][] = [
    ['Reg No', 'Challan No', 'Date', 'Reason / Violation', 'Amount (INR)', 'Status', 'Notes'],
  ];

  vehicles.forEach((v) => {
    const pending = v.challans.filter((c) => c.status === 'pending');
    const pendAmt = pending.reduce((s, c) => s + c.amount, 0);
    rows.push([
      ...vehicleToRowArray(v, customOrganizations),
      pending.length,
      pendAmt,
      v.challans.length,
    ]);
    v.challans.forEach((c) => {
      challanRows.push([v.regNo, c.challanNo, c.date, c.reason, c.amount, c.status, c.notes ?? '']);
    });
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = header.map((h) => ({ wch: Math.max(15, Math.min(28, h.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Vehicles_All_Details');

  const wsCh = XLSX.utils.aoa_to_sheet(challanRows);
  XLSX.utils.book_append_sheet(wb, wsCh, 'Challans');

  XLSX.writeFile(wb, 'HR_Ledger_Vehicles_Full_Export.xlsx');
}

export function exportVehiclesToCsv(
  vehicles: VehicleRecord[],
  customOrganizations: CustomOrganizationUnit[]
): string {
  const esc = (v: string | number | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    ...VEHICLE_TEMPLATE_HEADERS,
    'Pending Challans Count',
    'Pending Challans Amount (INR)',
  ]
    .map((h) => esc(h))
    .join(',');

  const lines = vehicles.map((v) => {
    const pending = v.challans.filter((c) => c.status === 'pending');
    const pendAmt = pending.reduce((s, c) => s + c.amount, 0);
    return [...vehicleToRowArray(v, customOrganizations), pending.length, pendAmt]
      .map((cell) => esc(cell))
      .join(',');
  });

  return [header, ...lines].join('\r\n');
}

export function parseVehiclesSpreadsheet(
  rows: unknown[][],
  defaultOrg: string,
  customOrganizations: CustomOrganizationUnit[]
): VehicleRecord[] {
  if (rows.length === 0) return [];

  let headerIdx = -1;
  let headers: string[] = [];

  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const norm = rows[i].map((c) => String(c ?? '').toLowerCase().trim());
    if (norm.some((h) => h.includes('reg no') || h.includes('registration') || h === 'reg')) {
      headerIdx = i;
      headers = norm;
      break;
    }
  }

  if (headerIdx === -1) return [];

  const findCol = (...patterns: string[]): number => {
    for (const p of patterns) {
      const idx = headers.findIndex((h) => h.includes(p));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const col = {
    group: findCol('vehicle group', 'group'),
    org: findCol('organization', 'branch'),
    regNo: findCol('reg no', 'registration', 'vehicle no'),
    model: findCol('model'),
    type: findCol('vehicle type', 'type'),
    fuel: findCol('fuel'),
    year: findCol('year'),
    color: findCol('color', 'colour'),
    gpsLoc: findCol('gps location', 'location name'),
    gpsLat: findCol('gps lat', 'latitude'),
    gpsLng: findCol('gps lon', 'gps lng', 'longitude'),
    gpsDevice: findCol('device id', 'imei'),
    gpsSim: findCol('sim'),
    gpsProvider: findCol('gps provider'),
    gpsUrl: findCol('tracker', 'maps url', 'map url'),
    insProvider: findCol('insurance provider', 'insurer'),
    insNo: findCol('insurance policy no', 'insurance no', 'policy no'),
    insFrom: findCol('insurance valid from'),
    insExpiry: findCol('insurance expiry', 'policy expiry'),
    insAmt: findCol('insurance premium', 'premium'),
    insIdv: findCol('idv'),
    insNotes: findCol('insurance notes'),
    pucNo: findCol('puc no', 'puc number'),
    pucProvider: findCol('puc testing', 'testing centre', 'puc centre'),
    pucFrom: findCol('puc valid from'),
    pucExpiry: findCol('puc expiry'),
    pucNotes: findCol('puc notes'),
    fcNo: findCol('fc no', 'fc number'),
    fcProvider: findCol('fc rto', 'rto office'),
    fcFrom: findCol('fc valid from'),
    fcExpiry: findCol('fc expiry'),
    fcNotes: findCol('fc notes'),
    rtNo: findCol('road tax receipt', 'road tax no'),
    rtProvider: findCol('road tax rto', 'rto / type'),
    rtFrom: findCol('road tax valid from'),
    rtExpiry: findCol('road tax expiry'),
    rtAmt: findCol('road tax amount'),
    rtNotes: findCol('road tax notes'),
    drvName: findCol('driver name'),
    drvPhone: findCol('driver phone', 'driver mobile'),
    drvLic: findCol('license no', 'licence no'),
    drvLicExp: findCol('license expiry', 'licence expiry'),
    drvAddr: findCol('driver address'),
    drvNotes: findCol('driver notes'),
    vehNotes: findCol('vehicle notes'),
  };

  const now = new Date().toISOString();
  const results: VehicleRecord[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');
    const rawCell = (idx: number) => (idx >= 0 && idx < r.length ? r[idx] : '');

    const regNo = cell(col.regNo).toUpperCase();
    const model = cell(col.model);
    if (!regNo && !model) continue;

    results.push({
      id: `veh-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      group: matchVehicleGroup(cell(col.group)),
      organization: matchOrgId(cell(col.org), defaultOrg, customOrganizations),
      regNo: regNo || `VEH-${i}`,
      model: model || 'Unnamed Vehicle',
      vehicleType: cell(col.type) || 'SUV',
      fuelType: cell(col.fuel) || 'Diesel',
      year: cell(col.year),
      color: cell(col.color),
      imageUrl: '',
      gps: {
        locationName: cell(col.gpsLoc),
        latitude: cell(col.gpsLat),
        longitude: cell(col.gpsLng),
        deviceId: cell(col.gpsDevice),
        simNumber: cell(col.gpsSim),
        provider: cell(col.gpsProvider),
        mapUrl: cell(col.gpsUrl),
        lastUpdated: cell(col.gpsLoc) || cell(col.gpsLat) ? now : '',
      },
      insurance: {
        provider: cell(col.insProvider),
        number: cell(col.insNo),
        validFrom: normalizeDateCell(rawCell(col.insFrom)),
        expiryDate: normalizeDateCell(rawCell(col.insExpiry)),
        amount: parseNum(rawCell(col.insAmt)),
        idv: parseNum(rawCell(col.insIdv)),
        notes: cell(col.insNotes),
        imageUrl: '',
      },
      puc: {
        number: cell(col.pucNo),
        provider: cell(col.pucProvider),
        validFrom: normalizeDateCell(rawCell(col.pucFrom)),
        expiryDate: normalizeDateCell(rawCell(col.pucExpiry)),
        notes: cell(col.pucNotes),
        imageUrl: '',
      },
      fc: {
        number: cell(col.fcNo),
        provider: cell(col.fcProvider),
        validFrom: normalizeDateCell(rawCell(col.fcFrom)),
        expiryDate: normalizeDateCell(rawCell(col.fcExpiry)),
        notes: cell(col.fcNotes),
        imageUrl: '',
      },
      roadTax: {
        number: cell(col.rtNo),
        provider: cell(col.rtProvider),
        validFrom: normalizeDateCell(rawCell(col.rtFrom)),
        expiryDate: normalizeDateCell(rawCell(col.rtExpiry)),
        amount: parseNum(rawCell(col.rtAmt)),
        notes: cell(col.rtNotes),
        imageUrl: '',
      },
      driver: {
        name: cell(col.drvName),
        phone: cell(col.drvPhone),
        licenseNo: cell(col.drvLic),
        licenseExpiry: normalizeDateCell(rawCell(col.drvLicExp)),
        address: cell(col.drvAddr),
        notes: cell(col.drvNotes),
      },
      challans: [],
      notes: cell(col.vehNotes),
      updatedAt: now,
    });
  }

  return results;
}
