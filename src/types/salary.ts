export type TSalaryMode = 'auto' | 'manual';

export type CompanyId = 'jayam' | 'svj';
export type OrgScope = 'group' | CompanyId;

export type NavSection =
  | 'overview'
  | 'ledger'
  | 'departments'
  | 'accommodation'
  | 'eb'
  | 'canteen'
  | 'vehicles'
  | 'admin'
  | 'notes'
  | 'data';

export type DefaultAdminCategoryId =
  | 'suppliers'
  | 'uniforms'
  | 'ppe'
  | 'transports'
  | 'welfare'
  | 'maintenance'
  | 'stores'
  | 'festival'
  | 'diary-gifts';

export type AdminCategoryId = DefaultAdminCategoryId | (string & {});

export interface CustomAdminCategory {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
}

export interface CustomOrganizationUnit {
  id: string;
  label: string;
  shortLabel: string;
  branchId: CompanyId;
  description?: string;
}

export interface AdminContact {
  id: string;
  category: AdminCategoryId;
  branch: string; // 'group' | 'jayam' | 'svj' | custom org id
  name: string;
  contactPerson: string;
  phone: string;
  altPhone?: string;
  email?: string;
  address?: string;
  gstNo?: string;
  itemsSupplied?: string;
  notes?: string;
  updatedAt: string;
}

export type VehicleGroup = 'company' | 'md';

export interface VehicleChallan {
  id: string;
  challanNo: string;
  date: string;
  reason: string;
  amount: number;
  status: 'pending' | 'paid';
  receiptImageUrl?: string;
  notes?: string;
}

export interface VehicleDocumentInfo {
  number: string;
  provider?: string;
  validFrom?: string;
  expiryDate: string; // YYYY-MM-DD
  amount?: number;
  notes?: string;
  imageUrl?: string;
}

export interface VehicleDriverInfo {
  name: string;
  phone: string;
  licenseNo: string;
  licenseExpiry: string; // YYYY-MM-DD
  address?: string;
  notes?: string;
}

export interface VehicleGpsInfo {
  locationName?: string;
  latitude?: string;
  longitude?: string;
  deviceId?: string;
  simNumber?: string;
  provider?: string;
  mapUrl?: string;
  lastUpdated?: string;
}

export interface VehicleRecord {
  id: string;
  group: VehicleGroup; // 'company' vs 'md'
  organization: string; // e.g. 'jayam', 'svj', 'group', or custom org id
  regNo: string;
  model: string;
  vehicleType: string; // e.g. Car, SUV, Tempo, Truck, Two-Wheeler
  fuelType: string; // Diesel, Petrol, EV, CNG
  year?: string;
  color?: string;
  imageUrl?: string;
  insurance: VehicleDocumentInfo & { idv?: number };
  puc: VehicleDocumentInfo;
  fc: VehicleDocumentInfo;
  roadTax: VehicleDocumentInfo;
  driver: VehicleDriverInfo;
  gps?: VehicleGpsInfo;
  challans: VehicleChallan[];
  notes?: string;
  updatedAt: string;
}

export type NoteColorTag = 'default' | 'lime' | 'blue' | 'amber' | 'rose' | 'violet';

export interface DashboardNote {
  id: string;
  title: string;
  content: string;
  tag: string;
  color: NoteColorTag;
  pinned: boolean;
  updatedAt: string;
}

export interface ReminderRule {
  id: string;
  title: string;
  description: string;
  dayOfMonth: number; // 1–28
  leadDays: number; // warn N days before due day
  targetSection: NavSection;
  enabled: boolean;
  isDefault?: boolean;
  completedPeriods?: string[]; // ['2026-12', ...]
}

export interface MonthEntry {
  id: string;
  month: string;
  turnover: number;
  staffSalary: number;
  bihariSalary: number;
  bengaliSalary: number;
  rssFabrication: number;
  tSalaryManual: number;
  dSalary: number;
}

export interface ComputedMonthRow extends MonthEntry {
  tSalary: number;
  netSalary: number;
  staffPct: number | null;
  bihariPct: number | null;
  bengaliPct: number | null;
  rssPct: number | null;
  tSalaryPct: number | null;
  dSalaryPct: number | null;
  netSalaryPct: number | null;
}

export interface AccommodationItem {
  id: string;
  location: string;
  ownerName: string;
  contactNumber: string;
  advance: number;
  rent: number;
  roomsCount: number;
  imageUrl?: string;
  mapUrl?: string;
}

export interface EbConsumer {
  id: string;
  serviceNumber: string;
  location: string;
  plotNo: string;
  address: string;
}

// Keyed by fiscal year -> month label (e.g. 'Apr-26') -> consumerId -> amount
export type EbBillsByFy = Record<string, Record<string, Record<string, number>>>;

export type DefaultCanteenUnitId = 'svj-1' | 'svj-2' | 'jayam-1';
export type CanteenUnitId = DefaultCanteenUnitId | (string & {});

export interface CanteenCreditEntry {
  id: string;
  unitId: CanteenUnitId;
  date: string; // e.g. '30-Apr-26'
  month: string; // e.g. 'Apr-26'
  particulars: string; // e.g. 'STAFF & WORKERS - WELFARE'
  voucherType: string; // e.g. 'Journal'
  voucherNo: string; // e.g. 'JV/21/26-27'
  creditAmount: number;
  useCase?: string; // e.g. 'Gas Cylinder', 'Food / Canteen'
  supplierName?: string; // e.g. 'Bharat Gas Agency', 'Annapurna Caterers'
}

export interface CanteenOpeningBalances {
  [unitId: string]: number;
}

export interface ThresholdSettings {
  netTargetPct: number;
  categoryWarnPct: number;
  ebTargetPct: number;
  canteenTargetPct: number;
  tSalaryMode: TSalaryMode;
}

export interface BranchData {
  id: CompanyId;
  name: string;
  branchLabel: string;
  years: Record<string, MonthEntry[]>;
  accommodations: AccommodationItem[];
  ebConsumers: EbConsumer[];
  ebBills: EbBillsByFy;
  canteenEntries: Record<string, CanteenCreditEntry[]>; // keyed by FY
  canteenOpeningBalances: CanteenOpeningBalances;
}

export interface OrganizationStore {
  activeScope: OrgScope;
  activeFy: string;
  branches: Record<CompanyId, BranchData>;
  settings: ThresholdSettings;
  adminContacts?: AdminContact[];
  notes?: DashboardNote[];
  reminders?: ReminderRule[];
  vehicles?: VehicleRecord[];
  customCategories?: CustomAdminCategory[];
  customUseCasesByCategory?: Record<string, string[]>;
  customOrganizations?: CustomOrganizationUnit[];
}
