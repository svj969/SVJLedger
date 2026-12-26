import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Car,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Fuel,
  ImagePlus,
  LocateFixed,
  MapPin,
  Navigation,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  CustomOrganizationUnit,
  OrgScope,
  VehicleChallan,
  VehicleDocumentInfo,
  VehicleGroup,
  VehicleRecord,
} from '../types/salary';
import { readSpreadsheetRows } from '../utils/excel';
import { formatINR } from '../utils/formatters';
import { compressImageToDataUrl } from '../utils/imageCompress';
import {
  downloadVehicleTemplate,
  exportVehiclesToExcel,
  parseVehiclesSpreadsheet,
} from '../utils/vehicleExcel';
import { InlineAddOptionButton } from './InlineAddOption';
import { evaluateVehicleExpiryAlerts } from './NotificationReminders';

interface VehicleTrackerPanelProps {
  activeScope: OrgScope;
  orgLabel: string;
  vehicles: VehicleRecord[];
  customOrganizations: CustomOrganizationUnit[];
  onAddVehicle: (vehicle: Omit<VehicleRecord, 'id' | 'updatedAt'>) => void;
  onUpdateVehicle: (vehicle: VehicleRecord) => void;
  onDeleteVehicle: (id: string) => void;
  onBulkImportVehicles: (items: VehicleRecord[]) => void;
  onAddOrganization: (label: string) => string;
  onNotify: (msg: string) => void;
}

type DocTab = 'insurance' | 'puc' | 'fc' | 'roadTax' | 'challans' | 'driver' | 'gps';

const VEHICLE_TYPES = ['Car', 'SUV', 'Van / Tempo', 'Pickup / LCV', 'Truck', 'Bus', 'Two-Wheeler', 'Forklift'];
const FUEL_TYPES = ['Diesel', 'Petrol', 'EV', 'CNG', 'Hybrid'];

function daysUntil(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getExpiryStatus(dateStr: string | undefined): {
  label: string;
  short: string;
  tone: 'ok' | 'warn' | 'expired' | 'missing';
  days: number | null;
} {
  const days = daysUntil(dateStr);
  if (days === null) return { label: 'Not Set', short: 'Not set', tone: 'missing', days: null };
  if (days < 0) return { label: `Expired (${Math.abs(days)}d ago)`, short: 'Expired', tone: 'expired', days };
  if (days === 0) return { label: 'Due Today', short: 'Today', tone: 'expired', days };
  if (days <= 30) return { label: `Due in ${days}d`, short: `${days}d left`, tone: 'warn', days };
  return { label: `Valid · ${days}d left`, short: `${days}d left`, tone: 'ok', days };
}

function formatDateDisplay(dateStr: string | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getMonthDayParts(dateStr: string | undefined): { mon: string; day: string } {
  if (!dateStr) return { mon: 'SET', day: '--' };
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return { mon: 'DUE', day: '--' };
  return {
    mon: d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase(),
    day: String(d.getDate()).padStart(2, '0'),
  };
}

function buildMapsHref(v: VehicleRecord): string {
  const explicit = (v.gps?.mapUrl || '').trim();
  if (explicit && (explicit.startsWith('http://') || explicit.startsWith('https://'))) {
    return explicit;
  }
  const lat = (v.gps?.latitude || '').trim();
  const lng = (v.gps?.longitude || '').trim();
  if (lat && lng) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  const loc = (v.gps?.locationName || '').trim();
  if (loc) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc)}`;
  }
  return 'https://www.google.com/maps/search/?api=1&query=Avadi+Chennai+Tamil+Nadu';
}

function createEmptyVehicle(group: VehicleGroup, organization: string): Omit<VehicleRecord, 'id' | 'updatedAt'> {
  return {
    group,
    organization,
    regNo: '',
    model: '',
    vehicleType: group === 'md' ? 'SUV' : 'Van / Tempo',
    fuelType: 'Diesel',
    year: String(new Date().getFullYear()),
    color: '',
    imageUrl: '',
    insurance: { number: '', provider: '', validFrom: '', expiryDate: '', amount: 0, idv: 0, imageUrl: '', notes: '' },
    puc: { number: '', provider: '', validFrom: '', expiryDate: '', amount: 0, imageUrl: '', notes: '' },
    fc: { number: '', provider: '', validFrom: '', expiryDate: '', amount: 0, imageUrl: '', notes: '' },
    roadTax: { number: '', provider: '', validFrom: '', expiryDate: '', amount: 0, imageUrl: '', notes: '' },
    driver: { name: '', phone: '', licenseNo: '', licenseExpiry: '', address: '', notes: '' },
    gps: { locationName: '', latitude: '', longitude: '', deviceId: '', simNumber: '', provider: '', mapUrl: '', lastUpdated: '' },
    challans: [],
    notes: '',
  };
}

function toneClasses(tone: 'ok' | 'warn' | 'expired' | 'missing') {
  if (tone === 'expired') return 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300';
  if (tone === 'warn') return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
  if (tone === 'ok') return 'bg-[#e9f9bf] text-[#1a2e05] dark:bg-[#d4ff32]/20 dark:text-[#d4ff32]';
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
}

function dotToneBg(tone: 'ok' | 'warn' | 'expired' | 'missing') {
  if (tone === 'expired') return 'bg-red-600 text-white';
  if (tone === 'warn') return 'bg-amber-500 text-slate-950';
  if (tone === 'ok') return 'bg-[#101214] text-[#d4ff32]';
  return 'bg-slate-500 text-white';
}

export function VehicleTrackerPanel({
  activeScope,
  orgLabel,
  vehicles,
  customOrganizations,
  onAddVehicle,
  onUpdateVehicle,
  onDeleteVehicle,
  onBulkImportVehicles,
  onAddOrganization,
  onNotify,
}: VehicleTrackerPanelProps) {
  const [groupTab, setGroupTab] = useState<'all' | VehicleGroup>('all');
  const [orgFilter, setOrgFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(vehicles[0]?.id ?? null);
  const [docTab, setDocTab] = useState<DocTab>('insurance');
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; title: string } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);

  // Add/Edit Vehicle Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleRecord | null>(null);
  const [draft, setDraft] = useState<Omit<VehicleRecord, 'id' | 'updatedAt'>>(() =>
    createEmptyVehicle('company', activeScope === 'group' ? 'svj' : activeScope)
  );

  // Challan Modal
  const [challanOpen, setChallanOpen] = useState(false);
  const [challanDraft, setChallanDraft] = useState<Omit<VehicleChallan, 'id'>>({
    challanNo: '',
    date: new Date().toISOString().slice(0, 10),
    reason: '',
    amount: 0,
    status: 'pending',
    receiptImageUrl: '',
    notes: '',
  });

  // Quick image upload refs
  const quickImgRef = useRef<HTMLInputElement | null>(null);
  const quickImgTargetRef = useRef<'vehicle' | 'insurance' | 'puc' | 'fc' | 'roadTax' | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  const expiryAlerts = useMemo(() => evaluateVehicleExpiryAlerts(vehicles, 30), [vehicles]);

  const orgOptions = useMemo(() => {
    const base = [
      { id: 'group', label: 'Group / Both Branches' },
      { id: 'jayam', label: 'Jayam (Branch 1)' },
      { id: 'svj', label: 'SVJ Lasertech (Branch 2)' },
    ];
    const extras = customOrganizations.map((o) => ({ id: o.id, label: o.label }));
    return [...base, ...extras];
  }, [customOrganizations]);

  const getOrgDisplay = (id: string) => {
    if (id === 'group') return 'Group';
    if (id === 'jayam') return 'Jayam-1';
    if (id === 'svj') return 'SVJ-2';
    return customOrganizations.find((o) => o.id === id)?.shortLabel ?? id;
  };

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (groupTab !== 'all' && v.group !== groupTab) return false;
      if (orgFilter !== 'all' && v.organization !== orgFilter) return false;
      if (
        activeScope !== 'group' &&
        orgFilter === 'all' &&
        v.organization !== 'group' &&
        v.organization !== activeScope
      ) {
        const customMatch = customOrganizations.find((o) => o.id === v.organization);
        if (!customMatch || customMatch.branchId !== activeScope) return false;
      }
      if (!q) return true;
      return (
        v.regNo.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.vehicleType.toLowerCase().includes(q) ||
        v.driver.name.toLowerCase().includes(q) ||
        v.driver.phone.toLowerCase().includes(q) ||
        v.gps?.locationName?.toLowerCase().includes(q) ||
        v.insurance.provider?.toLowerCase().includes(q) ||
        v.insurance.number.toLowerCase().includes(q)
      );
    });
  }, [vehicles, groupTab, orgFilter, activeScope, searchQuery, customOrganizations]);

  const companyCount = useMemo(() => vehicles.filter((v) => v.group === 'company').length, [vehicles]);
  const mdCount = useMemo(() => vehicles.filter((v) => v.group === 'md').length, [vehicles]);

  const selectedVehicle = useMemo(() => {
    if (filteredVehicles.length === 0) return null;
    return filteredVehicles.find((v) => v.id === selectedId) ?? filteredVehicles[0];
  }, [filteredVehicles, selectedId]);

  const nextRenewal = useMemo(() => {
    if (!selectedVehicle) return null;
    const rawCandidates: Array<{ tab: DocTab; label: string; date: string; days: number | null }> = [
      { tab: 'insurance', label: 'Insurance Renewal', date: selectedVehicle.insurance.expiryDate, days: daysUntil(selectedVehicle.insurance.expiryDate) },
      { tab: 'puc', label: 'PUC Certificate', date: selectedVehicle.puc.expiryDate, days: daysUntil(selectedVehicle.puc.expiryDate) },
      { tab: 'fc', label: 'FC (Fitness)', date: selectedVehicle.fc.expiryDate, days: daysUntil(selectedVehicle.fc.expiryDate) },
      { tab: 'roadTax', label: 'Road Tax', date: selectedVehicle.roadTax.expiryDate, days: daysUntil(selectedVehicle.roadTax.expiryDate) },
      { tab: 'driver', label: 'Driver License', date: selectedVehicle.driver.licenseExpiry, days: daysUntil(selectedVehicle.driver.licenseExpiry) },
    ];
    const candidates = rawCandidates.filter((c) => Boolean(c.date) && c.days !== null);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (a.days ?? 99999) - (b.days ?? 99999));
    return candidates[0];
  }, [selectedVehicle]);

  const selectedPendingChallanAmt = useMemo(() => {
    if (!selectedVehicle) return 0;
    return selectedVehicle.challans
      .filter((c) => c.status === 'pending')
      .reduce((s, c) => s + c.amount, 0);
  }, [selectedVehicle]);

  const selectedPendingChallanCount = useMemo(() => {
    if (!selectedVehicle) return 0;
    return selectedVehicle.challans.filter((c) => c.status === 'pending').length;
  }, [selectedVehicle]);

  const jumpToDocTab = (tab: DocTab) => {
    setDocTab(tab);
    window.setTimeout(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const openAddModal = (defaultGroup?: VehicleGroup) => {
    setEditing(null);
    const grp = defaultGroup ?? (groupTab === 'md' ? 'md' : 'company');
    setDraft(createEmptyVehicle(grp, activeScope === 'group' ? 'svj' : activeScope));
    setModalOpen(true);
  };

  const openEditModal = (v: VehicleRecord) => {
    setEditing(v);
    setDraft({
      group: v.group,
      organization: v.organization,
      regNo: v.regNo,
      model: v.model,
      vehicleType: v.vehicleType,
      fuelType: v.fuelType,
      year: v.year ?? '',
      color: v.color ?? '',
      imageUrl: v.imageUrl ?? '',
      insurance: { ...v.insurance },
      puc: { ...v.puc },
      fc: { ...v.fc },
      roadTax: { ...v.roadTax },
      driver: { ...v.driver },
      gps: {
        locationName: v.gps?.locationName ?? '',
        latitude: v.gps?.latitude ?? '',
        longitude: v.gps?.longitude ?? '',
        deviceId: v.gps?.deviceId ?? '',
        simNumber: v.gps?.simNumber ?? '',
        provider: v.gps?.provider ?? '',
        mapUrl: v.gps?.mapUrl ?? '',
        lastUpdated: v.gps?.lastUpdated ?? '',
      },
      challans: [...v.challans],
      notes: v.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.regNo.trim() || !draft.model.trim()) {
      onNotify('Enter registration number and vehicle model.');
      return;
    }
    const clean: Omit<VehicleRecord, 'id' | 'updatedAt'> = {
      ...draft,
      regNo: draft.regNo.trim().toUpperCase(),
      model: draft.model.trim(),
    };
    if (editing) {
      onUpdateVehicle({ ...editing, ...clean, updatedAt: new Date().toISOString() });
      setSelectedId(editing.id);
      onNotify(`Updated ${clean.regNo} (${clean.model}).`);
    } else {
      onAddVehicle(clean);
      onNotify(`Added ${clean.regNo} to ${clean.group === 'md' ? 'MD Vehicles' : 'Company Vehicles'}.`);
    }
    setModalOpen(false);
  };

  const triggerQuickImage = (target: 'vehicle' | 'insurance' | 'puc' | 'fc' | 'roadTax') => {
    quickImgTargetRef.current = target;
    window.setTimeout(() => quickImgRef.current?.click(), 0);
  };

  const handleQuickImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = quickImgTargetRef.current;
    if (!file || !target || !selectedVehicle) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (target === 'vehicle') {
        onUpdateVehicle({ ...selectedVehicle, imageUrl: dataUrl, updatedAt: new Date().toISOString() });
      } else {
        onUpdateVehicle({
          ...selectedVehicle,
          [target]: { ...selectedVehicle[target], imageUrl: dataUrl },
          updatedAt: new Date().toISOString(),
        });
      }
      onNotify(`Attached image to ${selectedVehicle.regNo}.`);
    } catch {
      onNotify('Could not process image. Choose a JPG, PNG, or WEBP file.');
    }
  };

  const handleDraftImage = async (
    file: File | undefined,
    target: 'vehicle' | 'insurance' | 'puc' | 'fc' | 'roadTax'
  ) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (target === 'vehicle') {
        setDraft((prev) => ({ ...prev, imageUrl: dataUrl }));
      } else {
        setDraft((prev) => ({
          ...prev,
          [target]: { ...prev[target], imageUrl: dataUrl },
        }));
      }
    } catch {
      onNotify('Could not load image file.');
    }
  };

  const captureBrowserGps = (mode: 'selected' | 'draft') => {
    if (!navigator.geolocation) {
      onNotify('Browser geolocation is not available on this device.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const timestamp = new Date().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        const autoUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
        if (mode === 'draft') {
          setDraft((prev) => ({
            ...prev,
            gps: {
              ...prev.gps,
              latitude: lat,
              longitude: lng,
              mapUrl: autoUrl,
              lastUpdated: timestamp,
              locationName: prev.gps?.locationName || `Captured GPS (${lat}, ${lng})`,
            },
          }));
        } else if (selectedVehicle) {
          onUpdateVehicle({
            ...selectedVehicle,
            gps: {
              ...selectedVehicle.gps,
              latitude: lat,
              longitude: lng,
              mapUrl: autoUrl,
              lastUpdated: timestamp,
              locationName: selectedVehicle.gps?.locationName || `Live Pin (${lat}, ${lng})`,
            },
            updatedAt: new Date().toISOString(),
          });
        }
        setLocatingGps(false);
        onNotify(`Captured GPS location: ${lat}, ${lng}`);
      },
      () => {
        setLocatingGps(false);
        onNotify('Location permission denied. Enter coordinates or paste a Maps link instead.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveChallan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    if (!challanDraft.reason.trim()) {
      onNotify('Enter challan offence / reason.');
      return;
    }
    const newChallan: VehicleChallan = {
      ...challanDraft,
      id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      challanNo: challanDraft.challanNo.trim() || `CH-${Date.now().toString().slice(-4)}`,
      amount: Number(challanDraft.amount) || 0,
    };
    onUpdateVehicle({
      ...selectedVehicle,
      challans: [newChallan, ...selectedVehicle.challans],
      updatedAt: new Date().toISOString(),
    });
    setChallanOpen(false);
    setChallanDraft({
      challanNo: '',
      date: new Date().toISOString().slice(0, 10),
      reason: '',
      amount: 0,
      status: 'pending',
      receiptImageUrl: '',
      notes: '',
    });
    onNotify(`Logged challan ${newChallan.challanNo} for ${selectedVehicle.regNo}.`);
  };

  const toggleChallanStatus = (challanId: string) => {
    if (!selectedVehicle) return;
    onUpdateVehicle({
      ...selectedVehicle,
      challans: selectedVehicle.challans.map((c) =>
        c.id === challanId ? { ...c, status: c.status === 'paid' ? 'pending' : 'paid' } : c
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const deleteChallan = (challanId: string) => {
    if (!selectedVehicle) return;
    onUpdateVehicle({
      ...selectedVehicle,
      challans: selectedVehicle.challans.filter((c) => c.id !== challanId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleExportExcel = () => {
    exportVehiclesToExcel(filteredVehicles, customOrganizations);
    onNotify(`Exported all details for ${filteredVehicles.length} vehicle(s) to Excel (.xlsx).`);
  };

  const handleDownloadTemplate = () => {
    downloadVehicleTemplate(filteredVehicles, customOrganizations);
    onNotify(
      filteredVehicles.length > 0
        ? `Downloaded full template pre-filled with ${filteredVehicles.length} vehicle(s).`
        : 'Downloaded blank Vehicle Tracker Excel template (all columns included).'
    );
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const sheetRows = await readSpreadsheetRows(file);
      const parsed = parseVehiclesSpreadsheet(
        sheetRows,
        activeScope === 'group' ? 'svj' : activeScope,
        customOrganizations
      );
      if (parsed.length === 0) {
        onNotify('No valid vehicle rows found. Please use the Template (.xlsx) headers (including Reg No).');
        return;
      }
      onBulkImportVehicles(parsed);
      onNotify(`Imported / updated ${parsed.length} vehicle(s) from ${file.name}.`);
    } catch {
      onNotify('Failed to read file. Upload a valid .xlsx, .xls, or .csv spreadsheet.');
    }
  };

  const renderDocCard = (
    title: string,
    docKey: 'insurance' | 'puc' | 'fc' | 'roadTax',
    doc: VehicleDocumentInfo & { idv?: number },
    numberLabel: string,
    providerLabel: string
  ) => {
    const status = getExpiryStatus(doc.expiryDate);
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-[#f4f5f7] p-4 lg:col-span-7 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-[#0b0d0e] dark:text-white">{title}</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Record &amp; renewal validity for {selectedVehicle?.regNo}
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${toneClasses(status.tone)}`}>
              {status.label}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{numberLabel}</div>
              <div className="mt-1 break-all font-mono text-xs font-bold text-[#0b0d0e] dark:text-white">
                {doc.number || '—'}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{providerLabel}</div>
              <div className="mt-1 text-xs font-semibold text-[#0b0d0e] dark:text-white">
                {doc.provider || '—'}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Valid Until</div>
              <div className="mt-1 font-mono text-xs font-bold text-[#0b0d0e] dark:text-white">
                {formatDateDisplay(doc.expiryDate)}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {docKey === 'insurance' ? 'Premium / IDV' : 'Amount Paid'}
              </div>
              <div className="mt-1 font-mono text-xs font-bold tabular-nums text-[#0b0d0e] dark:text-white">
                {doc.amount ? formatINR(doc.amount, false) : '—'}
                {docKey === 'insurance' && doc.idv ? ` · IDV ${formatINR(doc.idv, false)}` : ''}
              </div>
            </div>
          </div>

          {doc.notes && (
            <div className="rounded-xl bg-white px-3 py-2 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              {doc.notes}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => selectedVehicle && openEditModal(selectedVehicle)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#d4ff32] dark:text-[#0b0d0e]"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit {title}</span>
            </button>
            <button
              type="button"
              onClick={() => triggerQuickImage(docKey)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{doc.imageUrl ? 'Replace Image' : 'Upload Image Copy'}</span>
            </button>
          </div>
        </div>

        {/* Policy / Certificate Image Preview Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-[#f4f5f7] p-4 lg:col-span-5 dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-2 text-xs font-bold text-[#0b0d0e] dark:text-white">
            {title} Copy / Photo
          </div>
          {doc.imageUrl ? (
            <button
              type="button"
              onClick={() => setLightboxUrl({ url: doc.imageUrl!, title: `${selectedVehicle?.regNo} — ${title}` })}
              className="group relative flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950"
            >
              <img
                src={doc.imageUrl}
                alt={`${title} document copy`}
                className="h-full w-full object-contain transition-transform group-hover:scale-[1.03]"
              />
              <span className="absolute bottom-2 right-2 rounded-full bg-[#0b0d0e]/80 px-3 py-1 text-[10px] font-semibold text-[#d4ff32]">
                Zoom Image
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => triggerQuickImage(docKey)}
              className="flex h-52 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white text-slate-500 transition-colors hover:border-[#0b0d0e] hover:text-[#0b0d0e] dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400"
            >
              <ImagePlus className="h-8 w-8 stroke-[1.5]" aria-hidden="true" />
              <span className="text-xs font-semibold">Upload {title} Image</span>
              <span className="text-[11px] text-slate-400">JPG, PNG, or WEBP saved offline</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const RAIL_ITEMS: Array<{ id: DocTab; label: string; Icon: typeof Car }> = [
    { id: 'insurance', label: 'Insurance Tracker', Icon: ShieldCheck },
    { id: 'puc', label: 'PUC Certificate', Icon: FileCheck2 },
    { id: 'fc', label: 'FC (Fitness)', Icon: CheckCircle2 },
    { id: 'roadTax', label: 'Road Tax', Icon: ReceiptText },
    { id: 'challans', label: 'Challans', Icon: AlertTriangle },
    { id: 'driver', label: 'Driver Details', Icon: UserRound },
    { id: 'gps', label: 'Vehicle GPS', Icon: MapPin },
  ];

  const renewalParts = getMonthDayParts(nextRenewal?.date);

  return (
    <div className="rounded-[28px] border border-slate-200/90 bg-[#f1f2f4] p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-950/60">
      <input
        ref={quickImgRef}
        type="file"
        accept="image/*"
        onChange={handleQuickImagePicked}
        className="hidden"
      />
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportExcel}
        className="hidden"
      />

      {/* ─── TOP BAR (Image 2 exact pill bar layout) ─── */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0b0d0e] text-[#d4ff32]">
            <Car className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-[#0b0d0e] leading-tight dark:text-white">
              Vehicle Tracker
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {orgLabel} · {vehicles.length} tracked
            </div>
          </div>
        </div>

        {/* Centered Pill Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Vehicle group"
          className="flex items-center gap-1 rounded-full bg-white p-1 shadow-xs dark:bg-slate-900"
        >
          {[
            { id: 'all' as const, label: `All (${vehicles.length})` },
            { id: 'company' as const, label: `Company (${companyCount})` },
            { id: 'md' as const, label: `MD Vehicles (${mdCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={groupTab === tab.id}
              onClick={() => setGroupTab(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                groupTab === tab.id
                  ? 'bg-[#0b0d0e] text-white dark:bg-[#d4ff32] dark:text-[#0b0d0e]'
                  : 'text-slate-600 hover:text-[#0b0d0e] dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right GPS pill + Template + Import + Export + Add */}
        <div className="no-print flex flex-wrap items-center gap-2">
          {selectedVehicle && (
            <a
              href={buildMapsHref(selectedVehicle)}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden xl:inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-medium text-[#0b0d0e] shadow-xs hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
            >
              <MapPin className="h-3.5 w-3.5 text-slate-600 dark:text-[#d4ff32]" aria-hidden="true" />
              <span className="max-w-[120px] truncate">
                {selectedVehicle.gps?.locationName || 'Avadi, Chennai'}
              </span>
            </a>
          )}
          <button
            type="button"
            onClick={handleDownloadTemplate}
            title="Download full Vehicle Tracker Excel template (all columns)"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-semibold text-[#0b0d0e] shadow-xs hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Template</span>
          </button>
          <button
            type="button"
            onClick={() => excelInputRef.current?.click()}
            title="Import all vehicle details from Excel or CSV"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 dark:bg-slate-800 dark:text-white whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            title="Export all vehicle details & challans to Excel (.xlsx)"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-semibold text-[#0b0d0e] shadow-xs hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#d4ff32] px-4 py-2 text-xs font-bold text-[#0b0d0e] shadow-xs hover:brightness-95 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>Add Vehicle</span>
          </button>
        </div>
      </div>

      {/* ─── POLICY, PUC, FC, ROAD TAX & DRIVER LICENSE EXPIRY ALERTS ─── */}
      {expiryAlerts.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-red-200/80 bg-white px-4 py-2.5 shadow-xs dark:border-red-900/50 dark:bg-slate-900">
          <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-bold text-red-700 dark:text-red-400 whitespace-nowrap shrink-0">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Expiry Reminders ({expiryAlerts.length}):</span>
          </span>
          {expiryAlerts.map((alert) => {
            const targetTab: DocTab =
              alert.docType === 'Insurance Policy'
                ? 'insurance'
                : alert.docType === 'PUC Certificate'
                ? 'puc'
                : alert.docType === 'FC (Fitness)'
                ? 'fc'
                : alert.docType === 'Road Tax'
                ? 'roadTax'
                : 'driver';
            const isExpired = alert.status === 'overdue' || alert.status === 'due-today';
            return (
              <button
                key={alert.id}
                type="button"
                onClick={() => {
                  setGroupTab('all');
                  setSelectedId(alert.vehicleId);
                  jumpToDocTab(targetTab);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  isExpired
                    ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
                    : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                }`}
              >
                <span>
                  {alert.regNo} · {alert.docType.replace(' Certificate', '').replace(' Policy', '')}
                </span>
                <span className="rounded-full bg-white/85 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums dark:bg-slate-900/60">
                  {alert.daysDiff < 0
                    ? `${Math.abs(alert.daysDiff)}d exp`
                    : alert.daysDiff === 0
                    ? 'Today'
                    : `${alert.daysDiff}d left`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ─── EMPTY STATE ─── */}
      {filteredVehicles.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[28px] border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f1f2f4] text-[#0b0d0e] dark:bg-slate-800 dark:text-[#d4ff32]">
            {groupTab === 'md' ? <Crown className="h-8 w-8" aria-hidden="true" /> : <Car className="h-8 w-8" aria-hidden="true" />}
          </div>
          <h3 className="mt-4 text-base font-bold text-[#0b0d0e] dark:text-white">
            No {groupTab === 'md' ? 'MD Vehicles' : groupTab === 'company' ? 'Company Vehicles' : 'Vehicles'} added yet
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Add your company fleet and separate MD vehicles to track Insurance (with policy photo), PUC, FC, Road Tax, Challans, Driver details, Vehicle photo &amp; live GPS location. Or upload the full Excel template to add many vehicles at once.
          </p>
          {vehicles.length === 0 && (
            <p className="mt-2.5 max-w-md rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              Already added vehicles in Preview? Open <strong>Import &amp; Rules → Export Full Backup (.json)</strong> in Preview, then click <strong>Restore Backup (.json)</strong> here to bring all vehicles &amp; photos over.
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0b0d0e] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Template (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal('company')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Company Vehicle</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal('md')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#d4ff32] px-5 py-2.5 text-xs font-bold text-[#0b0d0e] hover:brightness-95"
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add MD Vehicle</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-4">
          {/* ─── LEFT VERTICAL ICON RAIL (Image 2 signature rail) ─── */}
          <nav
            aria-label="Vehicle compliance sections"
            className="no-print hidden md:flex flex-col items-center gap-1.5 rounded-full bg-white p-2 shadow-xs self-start dark:bg-slate-900"
          >
            {RAIL_ITEMS.map(({ id, label, Icon }) => {
              const active = docTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => jumpToDocTab(id)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                    active
                      ? 'bg-[#0b0d0e] text-[#d4ff32] shadow-sm dark:bg-[#d4ff32] dark:text-[#0b0d0e]'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-[#0b0d0e] dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            })}
          </nav>

          {/* ─── RIGHT MAIN BENTO CANVAS ─── */}
          <div className="min-w-0 flex-1 space-y-4">
            {/* Search + Org filter + Fleet selector strip */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search reg no, model, driver..."
                  className="w-full rounded-full border border-white bg-white py-2 pl-8 pr-3 text-xs text-slate-900 shadow-xs focus:border-[#0b0d0e] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center gap-1">
                <select
                  aria-label="Filter vehicles by organization"
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="rounded-full border border-white bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">All Orgs</option>
                  {orgOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
                <InlineAddOptionButton
                  title="Add Organization"
                  placeholder="e.g. Unit-3"
                  buttonSize="sm"
                  onAdd={(label) => {
                    const id = onAddOrganization(label);
                    setOrgFilter(id);
                  }}
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {filteredVehicles.map((v) => {
                  const active = selectedVehicle?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedId(v.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#0b0d0e] text-[#d4ff32]'
                          : 'bg-white text-slate-700 shadow-xs hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {v.group === 'md' && <Crown className="h-3 w-3" aria-hidden="true" />}
                      <span className="font-mono">{v.regNo}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedVehicle && (
              <>
                {/* ─── ROW 1: HERO SILVER CARD (8 COLS) + COMPLIANCE HUB (4 COLS) ─── */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* HERO CARD (exact match to Image 2 BMW hero card) */}
                  <div className="relative flex flex-col justify-between overflow-hidden rounded-[28px] bg-gradient-to-br from-[#e6e7e9] via-[#d7d9dc] to-[#c4c7cb] p-5 sm:p-6 lg:col-span-8 dark:from-slate-800 dark:via-slate-900 dark:to-slate-950">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-[#0b0d0e] shadow-xs">
                            {selectedVehicle.group === 'md' ? 'MD Vehicle' : 'Company Fleet'}
                          </span>
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {getOrgDisplay(selectedVehicle.organization)} {selectedVehicle.year ? `· ${selectedVehicle.year}` : ''}
                          </span>
                        </div>
                        <h3 className="mt-3 text-3xl font-extrabold tracking-tight text-[#0b0d0e] sm:text-4xl dark:text-white">
                          {selectedVehicle.model}
                        </h3>
                        <p className="mt-1 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {selectedVehicle.regNo} · {selectedVehicle.vehicleType} · {selectedVehicle.fuelType}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => triggerQuickImage('vehicle')}
                          title="Upload vehicle photo"
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-[#0b0d0e] shadow-xs hover:bg-white"
                        >
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{selectedVehicle.imageUrl ? 'Photo' : 'Add Photo'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteVehicle(selectedVehicle.id);
                            onNotify(`Removed ${selectedVehicle.regNo}.`);
                          }}
                          aria-label="Delete vehicle"
                          className="rounded-full bg-white/90 p-2 text-red-600 shadow-xs hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Middle Floating Glass Stats + Vehicle Photo */}
                    <div className="my-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
                      <div className="space-y-2.5 sm:col-span-5">
                        <button
                          type="button"
                          onClick={() => jumpToDocTab('insurance')}
                          className="flex w-full items-center gap-3 rounded-2xl bg-white/60 p-3 text-left backdrop-blur-md transition-colors hover:bg-white/85 dark:bg-slate-800/75"
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4ff32] text-[#0b0d0e]">
                            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">Insurance Expiry</div>
                            <div className="truncate font-mono text-sm font-bold text-[#0b0d0e] dark:text-white">
                              {selectedVehicle.insurance.expiryDate
                                ? formatDateDisplay(selectedVehicle.insurance.expiryDate)
                                : 'Add Policy'}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => jumpToDocTab('puc')}
                          className="flex w-full items-center gap-3 rounded-2xl bg-white/50 p-3 text-left backdrop-blur-md transition-colors hover:bg-white/80 dark:bg-slate-800/65"
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/90 text-[#0b0d0e] dark:bg-slate-700 dark:text-white">
                            <Fuel className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">PUC / FC Status</div>
                            <div className="truncate font-mono text-sm font-bold text-[#0b0d0e] dark:text-white">
                              {selectedVehicle.puc.expiryDate
                                ? getExpiryStatus(selectedVehicle.puc.expiryDate).short
                                : 'Not Set'}
                            </div>
                          </div>
                        </button>
                      </div>

                      <div className="sm:col-span-7">
                        {selectedVehicle.imageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxUrl({
                                url: selectedVehicle.imageUrl!,
                                title: `${selectedVehicle.regNo} — ${selectedVehicle.model}`,
                              })
                            }
                            className="h-44 w-full overflow-hidden rounded-2xl bg-white/40 shadow-inner"
                          >
                            <img
                              src={selectedVehicle.imageUrl}
                              alt={selectedVehicle.model}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => triggerQuickImage('vehicle')}
                            className="flex h-44 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-500/40 bg-white/35 text-slate-700 transition-colors hover:bg-white/60 dark:text-slate-200"
                          >
                            <Car className="h-14 w-14 stroke-[1.2]" aria-hidden="true" />
                            <span className="text-xs font-semibold">Upload Vehicle Image</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Bottom Frosted Pill Bar (Image 2 "Three Finishes Ready · Configure Vehicle ↗") */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/75 px-4 py-2.5 backdrop-blur-md dark:bg-slate-900/75">
                      <div className="flex items-center gap-3">
                        <div className="flex -space-x-1.5">
                          <span
                            title="Insurance status"
                            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold ${dotToneBg(getExpiryStatus(selectedVehicle.insurance.expiryDate).tone)}`}
                          >
                            I
                          </span>
                          <span
                            title="PUC status"
                            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold ${dotToneBg(getExpiryStatus(selectedVehicle.puc.expiryDate).tone)}`}
                          >
                            P
                          </span>
                          <span
                            title="FC status"
                            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold ${dotToneBg(getExpiryStatus(selectedVehicle.fc.expiryDate).tone)}`}
                          >
                            F
                          </span>
                        </div>
                        <div className="leading-tight">
                          <div className="text-xs font-bold text-[#0b0d0e] dark:text-white">
                            {selectedVehicle.gps?.locationName ? 'GPS Linked' : 'Compliance Ready'}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Insurance, PUC, FC &amp; Road Tax
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditModal(selectedVehicle)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        <span>Update Vehicle</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* RIGHT CARD — COMPLIANCE HUB (exact match to Image 2 "Drive Concierge") */}
                  <div className="flex flex-col justify-between rounded-[28px] bg-white p-5 shadow-xs lg:col-span-4 dark:bg-slate-900">
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f1f2f4] text-[#0b0d0e] dark:bg-slate-800 dark:text-[#d4ff32]">
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="text-sm font-bold text-[#0b0d0e] dark:text-white">
                            Compliance Hub
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Manage all 6 vehicle records
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        {[
                          { id: 'insurance' as DocTab, title: 'Insurance', sub: getExpiryStatus(selectedVehicle.insurance.expiryDate).short, Icon: ShieldCheck },
                          { id: 'puc' as DocTab, title: 'PUC Cert.', sub: getExpiryStatus(selectedVehicle.puc.expiryDate).short, Icon: FileCheck2 },
                          { id: 'fc' as DocTab, title: 'FC Fitness', sub: getExpiryStatus(selectedVehicle.fc.expiryDate).short, Icon: CheckCircle2 },
                          { id: 'roadTax' as DocTab, title: 'Road Tax', sub: getExpiryStatus(selectedVehicle.roadTax.expiryDate).short, Icon: ReceiptText },
                        ].map(({ id, title, sub, Icon }) => {
                          const active = docTab === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => jumpToDocTab(id)}
                              className={`flex min-h-[86px] flex-col justify-between rounded-2xl p-3.5 text-left transition-all ${
                                active
                                  ? 'bg-[#0b0d0e] text-white'
                                  : 'bg-[#f1f2f4] text-[#0b0d0e] hover:bg-slate-200/80 dark:bg-slate-800 dark:text-white'
                              }`}
                            >
                              <Icon className={`h-4 w-4 ${active ? 'text-[#d4ff32]' : 'text-slate-600 dark:text-slate-300'}`} aria-hidden="true" />
                              <div>
                                <div className="text-xs font-bold">{title}</div>
                                <div className={`text-[10px] ${active ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {sub}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Quick Action Bar (exact match to Image 2 bottom box with lime button) */}
                    <div className="mt-4 rounded-2xl border border-slate-200/90 bg-[#fafafa] p-3.5 dark:border-slate-700 dark:bg-slate-800/40">
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {selectedVehicle.insurance.imageUrl
                          ? `Insurance copy attached · ${selectedVehicle.challans.length} challan(s)`
                          : 'Attach policy copy image, capture live GPS, or log challans.'}
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => triggerQuickImage('insurance')}
                            title="Attach Insurance Image"
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eceef1] text-[#0b0d0e] hover:bg-slate-200 dark:bg-slate-700 dark:text-white"
                          >
                            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => captureBrowserGps('selected')}
                            disabled={locatingGps}
                            title="Capture Live GPS Location"
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eceef1] text-[#0b0d0e] hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-700 dark:text-white"
                          >
                            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => jumpToDocTab('challans')}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#d4ff32] px-3.5 py-1.5 text-xs font-bold text-[#0b0d0e] hover:brightness-95"
                        >
                          <span>Challans</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ─── ROW 2: 3-COLUMN BOTTOM BENTO (EXACT MATCH TO IMAGE 2!) ─── */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {/* CARD 1: GPS LOCATION CARD (Embarcadero Center style) */}
                  <div className="flex flex-col justify-between rounded-[28px] bg-white p-5 shadow-xs dark:bg-slate-900">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="truncate text-sm font-bold text-[#0b0d0e] dark:text-white">
                          {selectedVehicle.gps?.locationName || 'Vehicle GPS Location'}
                        </h4>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {selectedVehicle.gps?.latitude && selectedVehicle.gps?.longitude
                            ? `${selectedVehicle.gps.latitude}, ${selectedVehicle.gps.longitude}`
                            : 'Tap GPS pin to set location'}
                        </p>
                      </div>
                      <a
                        href={buildMapsHref(selectedVehicle)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open GPS location in Google Maps"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f1f2f4] text-[#0b0d0e] hover:bg-[#d4ff32] dark:bg-slate-800 dark:text-white"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => jumpToDocTab('gps')}
                      className="relative mt-4 h-24 w-full overflow-hidden rounded-2xl bg-[#f1f2f4] text-left dark:bg-slate-800/70"
                    >
                      <svg viewBox="0 0 320 96" className="h-full w-full" aria-hidden="true">
                        <path d="M-10 72 C60 55, 110 88, 175 45 C220 18, 270 30, 330 16" stroke="#d1d5db" strokeWidth="5" fill="none" />
                        <path d="M-10 22 C80 42, 145 12, 210 52 C255 76, 290 62, 330 70" stroke="#e5e7eb" strokeWidth="4" fill="none" />
                        <path d="M40 100 L120 -5" stroke="#ffffff" strokeWidth="5" />
                        <path d="M210 100 L265 -5" stroke="#ffffff" strokeWidth="4" />
                        <path d="M-10 56 L330 48" stroke="#9ca3af" strokeWidth="2.5" strokeDasharray="6 4" fill="none" opacity="0.5" />
                      </svg>
                      <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#d4ff32] text-[#0b0d0e] shadow-md ring-4 ring-white/80">
                        <MapPin className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </button>
                  </div>

                  {/* CARD 2: UPCOMING RENEWAL / DRIVER CARD (Saturday Drive style) */}
                  <div className="flex flex-col justify-between rounded-[28px] bg-white p-5 shadow-xs dark:bg-slate-900">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-[#0b0d0e] dark:text-white">
                          {nextRenewal ? nextRenewal.label : 'Driver & Renewal'}
                        </h4>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {nextRenewal ? formatDateDisplay(nextRenewal.date) : 'Add expiry dates in Edit'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToDocTab(nextRenewal?.tab ?? 'driver')}
                        aria-label="Open renewal details"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f1f2f4] text-[#0b0d0e] hover:bg-[#d4ff32] dark:bg-slate-800 dark:text-white"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => jumpToDocTab(nextRenewal?.tab ?? 'driver')}
                      className="mt-4 flex items-center gap-3.5 rounded-2xl bg-[#f1f2f4] p-3.5 text-left transition-colors hover:bg-slate-200/70 dark:bg-slate-800/70"
                    >
                      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[#d4ff32] text-[#0b0d0e]">
                        <span className="text-[9px] font-bold leading-none">{renewalParts.mon}</span>
                        <span className="font-mono text-lg font-extrabold leading-tight">{renewalParts.day}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#0b0d0e] dark:text-white">
                          {selectedVehicle.driver.name || 'Assign Driver'}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {selectedVehicle.driver.phone || (nextRenewal ? getExpiryStatus(nextRenewal.date).label : 'No phone saved')}
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* CARD 3: DARK CHARCOAL HIGHLIGHT CARD (Road Network style) */}
                  <div className="flex flex-col justify-between rounded-[28px] bg-[#0b0d0e] p-5 text-white shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-white">Challan &amp; Tracker</h4>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {selectedVehicle.gps?.deviceId ? `Device ${selectedVehicle.gps.deviceId}` : 'Fleet compliance status'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToDocTab('challans')}
                        aria-label="Open challans"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-[#d4ff32] hover:text-[#0b0d0e]"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-4 rounded-2xl bg-[#16191d] p-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4ff32] text-[#0b0d0e]">
                          <Navigation className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white">
                            {selectedPendingChallanCount > 0
                              ? `${selectedPendingChallanCount} Pending Challan(s)`
                              : 'All Clear · 0 Pending'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {selectedVehicle.gps?.lastUpdated
                              ? `GPS updated ${selectedVehicle.gps.lastUpdated}`
                              : 'Click arrow to log challans'}
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between border-t border-white/10 pt-2.5 text-[11px]">
                        <span className="text-slate-400">Pending Fines</span>
                        <span className="font-mono text-base font-bold text-white tabular-nums">
                          {formatINR(selectedPendingChallanAmt, false)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ─── FULL DETAIL SECTION (All 6 Options + GPS!) ─── */}
                <div
                  ref={detailSectionRef}
                  className="rounded-[28px] bg-white p-5 shadow-xs dark:bg-slate-900"
                >
                  <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3 dark:border-slate-800">
                    {RAIL_ITEMS.map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setDocTab(id)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          docTab === id
                            ? 'bg-[#0b0d0e] text-[#d4ff32]'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {docTab === 'insurance' &&
                    renderDocCard('Insurance Policy', 'insurance', selectedVehicle.insurance, 'Policy Number', 'Insurance Company')}
                  {docTab === 'puc' &&
                    renderDocCard('PUC Certificate', 'puc', selectedVehicle.puc, 'Certificate No', 'Emission Centre')}
                  {docTab === 'fc' &&
                    renderDocCard('Fitness Certificate (FC)', 'fc', selectedVehicle.fc, 'FC Number', 'RTO Office')}
                  {docTab === 'roadTax' &&
                    renderDocCard('Road Tax', 'roadTax', selectedVehicle.roadTax, 'Receipt / Tax No', 'Tax Type / RTO')}

                  {docTab === 'gps' && (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="space-y-3 rounded-2xl bg-[#f4f5f7] p-4 lg:col-span-7 dark:bg-slate-800/40">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-[#0b0d0e] dark:text-white">
                              Vehicle GPS &amp; Location Tracker
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Save live coordinates, GPS device ID, SIM number &amp; map link
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => captureBrowserGps('selected')}
                            disabled={locatingGps}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#d4ff32] px-3.5 py-1.5 text-xs font-bold text-[#0b0d0e] hover:brightness-95 disabled:opacity-50"
                          >
                            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{locatingGps ? 'Locating…' : 'Capture Live GPS'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Location Name</div>
                            <div className="mt-1 text-xs font-bold text-[#0b0d0e] dark:text-white">
                              {selectedVehicle.gps?.locationName || '—'}
                            </div>
                          </div>
                          <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Coordinates</div>
                            <div className="mt-1 font-mono text-xs font-bold text-[#0b0d0e] dark:text-white">
                              {selectedVehicle.gps?.latitude && selectedVehicle.gps?.longitude
                                ? `${selectedVehicle.gps.latitude}, ${selectedVehicle.gps.longitude}`
                                : '—'}
                            </div>
                          </div>
                          <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">GPS Device / IMEI</div>
                            <div className="mt-1 font-mono text-xs font-bold text-[#0b0d0e] dark:text-white">
                              {selectedVehicle.gps?.deviceId || '—'}
                            </div>
                          </div>
                          <div className="rounded-xl bg-white p-3 dark:bg-slate-900">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">SIM / Provider</div>
                            <div className="mt-1 font-mono text-xs font-bold text-[#0b0d0e] dark:text-white">
                              {selectedVehicle.gps?.simNumber || '—'}{selectedVehicle.gps?.provider ? ` · ${selectedVehicle.gps.provider}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          <a
                            href={buildMapsHref(selectedVehicle)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-4 py-2 text-xs font-semibold text-[#d4ff32]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Open in Google Maps</span>
                          </a>
                          {selectedVehicle.gps?.latitude && selectedVehicle.gps?.longitude && (
                            <button
                              type="button"
                              onClick={() => {
                                const text = `${selectedVehicle.gps?.latitude}, ${selectedVehicle.gps?.longitude}`;
                                navigator.clipboard?.writeText(text).then(
                                  () => onNotify(`Copied GPS coordinates: ${text}`),
                                  () => onNotify(text)
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy Lat/Lng</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(selectedVehicle)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit GPS Details</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col justify-between rounded-2xl bg-[#0b0d0e] p-5 text-white lg:col-span-5">
                        <div>
                          <div className="text-xs font-bold text-[#d4ff32]">GPS Quick Preview</div>
                          <div className="mt-1 text-xs text-slate-400">
                            Last updated: {selectedVehicle.gps?.lastUpdated || 'Not recorded yet'}
                          </div>
                        </div>
                        <div className="relative my-4 h-36 overflow-hidden rounded-2xl bg-[#16191d]">
                          <svg viewBox="0 0 320 128" className="h-full w-full" aria-hidden="true">
                            <path d="M-10 92 C60 72, 120 112, 190 58 C230 28, 280 42, 330 22" stroke="#2c3138" strokeWidth="6" fill="none" />
                            <path d="M-10 30 C80 56, 150 18, 220 68 C265 98, 295 82, 330 88" stroke="#1f242a" strokeWidth="4" fill="none" />
                            <path d="M55 130 L135 -5" stroke="#22272e" strokeWidth="5" />
                            <path d="M225 130 L275 -5" stroke="#22272e" strokeWidth="4" />
                          </svg>
                          <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#d4ff32] text-[#0b0d0e] shadow-lg">
                            <MapPin className="h-6 w-6" aria-hidden="true" />
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Paste any live tracking link (FleetX, LocoNav, Tata Fleet Edge, or Google Maps) in Edit Vehicle.
                        </div>
                      </div>
                    </div>
                  )}

                  {docTab === 'driver' && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-2xl bg-[#f4f5f7] p-4 dark:bg-slate-800/50">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Driver Name</div>
                        <div className="mt-1 text-sm font-bold text-[#0b0d0e] dark:text-white">
                          {selectedVehicle.driver.name || '—'}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[#f4f5f7] p-4 dark:bg-slate-800/50">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Phone</div>
                        <div className="mt-1 font-mono text-sm font-bold text-[#0b0d0e] dark:text-white">
                          {selectedVehicle.driver.phone ? (
                            <a href={`tel:${selectedVehicle.driver.phone}`} className="inline-flex items-center gap-1.5 hover:underline">
                              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{selectedVehicle.driver.phone}</span>
                            </a>
                          ) : '—'}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[#f4f5f7] p-4 dark:bg-slate-800/50">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Driving License No</div>
                        <div className="mt-1 font-mono text-sm font-bold text-[#0b0d0e] dark:text-white">
                          {selectedVehicle.driver.licenseNo || '—'}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[#f4f5f7] p-4 dark:bg-slate-800/50">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">License Expiry</div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold text-[#0b0d0e] dark:text-white">
                            {formatDateDisplay(selectedVehicle.driver.licenseExpiry)}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${toneClasses(getExpiryStatus(selectedVehicle.driver.licenseExpiry).tone)}`}>
                            {getExpiryStatus(selectedVehicle.driver.licenseExpiry).short}
                          </span>
                        </div>
                      </div>
                      <div className="md:col-span-2 lg:col-span-4">
                        <button
                          type="button"
                          onClick={() => openEditModal(selectedVehicle)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-4 py-2 text-xs font-semibold text-[#d4ff32]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit Driver Details</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {docTab === 'challans' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          Traffic fines &amp; challans for <strong className="font-mono">{selectedVehicle.regNo}</strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => setChallanOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0d0e] px-4 py-2 text-xs font-semibold text-[#d4ff32]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Add Challan</span>
                        </button>
                      </div>

                      {selectedVehicle.challans.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500 dark:border-slate-700">
                          No challans recorded for {selectedVehicle.regNo}.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 bg-[#f4f5f7] text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                                <th className="px-3 py-2.5">Challan No</th>
                                <th className="px-3 py-2.5">Date</th>
                                <th className="px-3 py-2.5">Reason / Offence</th>
                                <th className="px-3 py-2.5 text-right">Amount</th>
                                <th className="px-3 py-2.5 text-center">Status</th>
                                <th className="px-3 py-2.5 text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {selectedVehicle.challans.map((ch) => (
                                <tr key={ch.id}>
                                  <td className="px-3 py-2.5 font-mono font-semibold text-[#0b0d0e] dark:text-white">{ch.challanNo}</td>
                                  <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{formatDateDisplay(ch.date)}</td>
                                  <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">{ch.reason}</td>
                                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#0b0d0e] dark:text-white">{formatINR(ch.amount, false)}</td>
                                  <td className="px-3 py-2.5 text-center">
                                    <button
                                      type="button"
                                      onClick={() => toggleChallanStatus(ch.id)}
                                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                        ch.status === 'paid' ? 'bg-[#e9f9bf] text-[#1a2e05]' : 'bg-red-100 text-red-700'
                                      }`}
                                    >
                                      {ch.status === 'paid' ? 'Paid' : 'Pending'}
                                    </button>
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    <button
                                      type="button"
                                      onClick={() => deleteChallan(ch.id)}
                                      aria-label="Delete challan"
                                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── ADD / EDIT VEHICLE MODAL (with Photo, GPS & all 6 Compliance Options) ─── */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vehicle-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 id="vehicle-modal-title" className="text-base font-bold text-[#0b0d0e] dark:text-white">
                {editing ? `Edit Vehicle — ${editing.regNo}` : 'Add Vehicle'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Vehicle Group</label>
                  <select
                    value={draft.group}
                    onChange={(e) => setDraft({ ...draft, group: e.target.value as VehicleGroup })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    <option value="company">Company Vehicle</option>
                    <option value="md">MD Vehicle (Separate)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Organization / Branch</label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <select
                      value={draft.organization}
                      onChange={(e) => setDraft({ ...draft, organization: e.target.value })}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      {orgOptions.map((o) => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                    <InlineAddOptionButton
                      title="Add Organization"
                      placeholder="e.g. Unit-3"
                      onAdd={(label) => {
                        const id = onAddOrganization(label);
                        setDraft((prev) => ({ ...prev, organization: id }));
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Reg No *</label>
                  <input
                    type="text"
                    required
                    value={draft.regNo}
                    onChange={(e) => setDraft({ ...draft, regNo: e.target.value })}
                    placeholder="TN 12 AB 1234"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Model / Name *</label>
                  <input
                    type="text"
                    required
                    value={draft.model}
                    onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                    placeholder="e.g. Toyota Innova Crysta"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Vehicle Type</label>
                  <select
                    value={draft.vehicleType}
                    onChange={(e) => setDraft({ ...draft, vehicleType: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {VEHICLE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Fuel Type</label>
                  <select
                    value={draft.fuelType}
                    onChange={(e) => setDraft({ ...draft, fuelType: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {FUEL_TYPES.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
              </div>

              {/* Vehicle Photo */}
              <div className="rounded-2xl border border-slate-200 bg-[#f4f5f7] p-3.5 dark:border-slate-700 dark:bg-slate-800/40">
                <label className="block font-bold text-[#0b0d0e] dark:text-white">Vehicle Image</label>
                <div className="mt-1.5 flex items-center gap-3">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleDraftImage(e.target.files?.[0], 'vehicle')}
                    className="text-xs text-slate-600 file:mr-3 file:rounded-full file:border-0 file:bg-[#0b0d0e] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#d4ff32] dark:text-slate-300"
                  />
                  {draft.imageUrl && (
                    <img src={draft.imageUrl} alt="Vehicle preview" className="h-10 w-16 rounded-lg object-cover border border-slate-200" />
                  )}
                </div>
              </div>

              {/* Vehicle GPS Tracker Details */}
              <div className="rounded-2xl border border-slate-200 bg-[#f4f5f7] p-4 dark:border-slate-700 dark:bg-slate-800/40">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0b0d0e] dark:text-white">Vehicle GPS &amp; Tracker</span>
                  <button
                    type="button"
                    onClick={() => captureBrowserGps('draft')}
                    disabled={locatingGps}
                    className="inline-flex items-center gap-1 rounded-full bg-[#d4ff32] px-3 py-1 text-[11px] font-bold text-[#0b0d0e]"
                  >
                    <LocateFixed className="h-3 w-3" aria-hidden="true" />
                    <span>{locatingGps ? 'Locating…' : 'Use Current GPS'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    placeholder="Location Name (e.g. Avadi Plant)"
                    value={draft.gps?.locationName ?? ''}
                    onChange={(e) => setDraft({ ...draft, gps: { ...draft.gps, locationName: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="Latitude (e.g. 13.1143)"
                    value={draft.gps?.latitude ?? ''}
                    onChange={(e) => setDraft({ ...draft, gps: { ...draft.gps, latitude: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="Longitude (e.g. 80.1098)"
                    value={draft.gps?.longitude ?? ''}
                    onChange={(e) => setDraft({ ...draft, gps: { ...draft.gps, longitude: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="GPS Device ID / IMEI"
                    value={draft.gps?.deviceId ?? ''}
                    onChange={(e) => setDraft({ ...draft, gps: { ...draft.gps, deviceId: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="SIM Number"
                    value={draft.gps?.simNumber ?? ''}
                    onChange={(e) => setDraft({ ...draft, gps: { ...draft.gps, simNumber: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="Live Tracker / Maps URL"
                    value={draft.gps?.mapUrl ?? ''}
                    onChange={(e) => setDraft({ ...draft, gps: { ...draft.gps, mapUrl: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              {/* Insurance with image */}
              <div className="rounded-2xl border border-slate-200 bg-[#f4f5f7] p-4 dark:border-slate-700 dark:bg-slate-800/40">
                <div className="mb-2.5 text-xs font-bold text-[#0b0d0e] dark:text-white">
                  Insurance Tracker (with Policy Image)
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <input
                    placeholder="Insurer Name"
                    value={draft.insurance.provider ?? ''}
                    onChange={(e) => setDraft({ ...draft, insurance: { ...draft.insurance, provider: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="Policy Number"
                    value={draft.insurance.number}
                    onChange={(e) => setDraft({ ...draft, insurance: { ...draft.insurance, number: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="date"
                    value={draft.insurance.expiryDate}
                    onChange={(e) => setDraft({ ...draft, insurance: { ...draft.insurance, expiryDate: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Premium (₹)"
                    value={draft.insurance.amount || ''}
                    onChange={(e) => setDraft({ ...draft, insurance: { ...draft.insurance, amount: Number(e.target.value) || 0 } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleDraftImage(e.target.files?.[0], 'insurance')}
                    className="text-[11px] text-slate-600 file:mr-2 file:rounded-full file:border-0 file:bg-[#d4ff32] file:px-3 file:py-1 file:text-[11px] file:font-bold file:text-[#0b0d0e]"
                  />
                  {draft.insurance.imageUrl && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Policy image attached</span>
                  )}
                </div>
              </div>

              {/* PUC, FC, Road Tax */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {([
                  { key: 'puc', label: 'PUC Certificate', numPh: 'PUC No', provPh: 'Testing Centre' },
                  { key: 'fc', label: 'FC (Fitness)', numPh: 'FC No', provPh: 'RTO Office' },
                  { key: 'roadTax', label: 'Road Tax', numPh: 'Receipt No', provPh: 'RTO / Type' },
                ] as const).map(({ key, label, numPh, provPh }) => (
                  <div key={key} className="space-y-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                    <div className="text-xs font-bold text-[#0b0d0e] dark:text-white">{label}</div>
                    <input
                      placeholder={numPh}
                      value={draft[key].number}
                      onChange={(e) => setDraft({ ...draft, [key]: { ...draft[key], number: e.target.value } })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      placeholder={provPh}
                      value={draft[key].provider ?? ''}
                      onChange={(e) => setDraft({ ...draft, [key]: { ...draft[key], provider: e.target.value } })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      type="date"
                      value={draft[key].expiryDate}
                      onChange={(e) => setDraft({ ...draft, [key]: { ...draft[key], expiryDate: e.target.value } })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    {key === 'roadTax' && (
                      <input
                        type="number"
                        min="0"
                        placeholder="Tax Amount (₹)"
                        value={draft.roadTax.amount || ''}
                        onChange={(e) => setDraft({ ...draft, roadTax: { ...draft.roadTax, amount: Number(e.target.value) || 0 } })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleDraftImage(e.target.files?.[0], key)}
                      className="w-full text-[10px] text-slate-500 file:mr-2 file:rounded-full file:border-0 file:bg-slate-100 file:px-2.5 file:py-0.5 file:text-[10px] file:font-semibold"
                    />
                  </div>
                ))}
              </div>

              {/* Driver Details */}
              <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="mb-2.5 text-xs font-bold text-[#0b0d0e] dark:text-white">Driver Details</div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <input
                    placeholder="Driver Name"
                    value={draft.driver.name}
                    onChange={(e) => setDraft({ ...draft, driver: { ...draft.driver, name: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="Phone Number"
                    value={draft.driver.phone}
                    onChange={(e) => setDraft({ ...draft, driver: { ...draft.driver, phone: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    placeholder="License Number"
                    value={draft.driver.licenseNo}
                    onChange={(e) => setDraft({ ...draft, driver: { ...draft.driver, licenseNo: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="date"
                    value={draft.driver.licenseExpiry}
                    onChange={(e) => setDraft({ ...draft, driver: { ...draft.driver, licenseExpiry: e.target.value } })}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#0b0d0e] px-5 py-2 text-xs font-bold text-[#d4ff32]"
                >
                  {editing ? 'Save Vehicle' : 'Add Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── ADD CHALLAN MODAL ─── */}
      {challanOpen && selectedVehicle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0b0d0e] dark:text-white">
                Add Challan — {selectedVehicle.regNo}
              </h3>
              <button
                type="button"
                onClick={() => setChallanOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveChallan} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="Challan No"
                  value={challanDraft.challanNo}
                  onChange={(e) => setChallanDraft({ ...challanDraft, challanNo: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <input
                  type="date"
                  value={challanDraft.date}
                  onChange={(e) => setChallanDraft({ ...challanDraft, date: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <input
                required
                placeholder="Reason / Offence (e.g. Overspeeding, Signal jump)"
                value={challanDraft.reason}
                onChange={(e) => setChallanDraft({ ...challanDraft, reason: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min="0"
                  placeholder="Amount (₹)"
                  value={challanDraft.amount || ''}
                  onChange={(e) => setChallanDraft({ ...challanDraft, amount: Number(e.target.value) || 0 })}
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <select
                  value={challanDraft.status}
                  onChange={(e) => setChallanDraft({ ...challanDraft, status: e.target.value as 'pending' | 'paid' })}
                  className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setChallanOpen(false)}
                  className="rounded-full border border-slate-200 px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#0b0d0e] px-4 py-2 font-bold text-[#d4ff32]"
                >
                  Save Challan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── IMAGE LIGHTBOX ─── */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between text-white">
              <span className="text-sm font-semibold">{lightboxUrl.title}</span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="rounded-full bg-white/15 p-1.5 hover:bg-white/25"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <img src={lightboxUrl.url} alt={lightboxUrl.title} className="max-h-[82vh] rounded-2xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
