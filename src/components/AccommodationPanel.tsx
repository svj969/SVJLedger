import {
  Building2,
  Camera,
  Download,
  ExternalLink,
  ImagePlus,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { AccommodationItem, ComputedMonthRow } from '../types/salary';
import {
  buildGoogleMapsLink,
  calcSafePct,
  exportAccommodationsToCsv,
  formatCompactINR,
  formatINR,
  formatPct,
} from '../utils/formatters';

interface AccommodationPanelProps {
  orgLabel: string;
  items: AccommodationItem[];
  grandTotal: ComputedMonthRow;
  activeMonthsCount: number;
  onAdd: (item: Omit<AccommodationItem, 'id'>) => void;
  onUpdate: (item: AccommodationItem) => void;
  onDelete: (id: string) => void;
  onNotify: (msg: string) => void;
}

const EMPTY_FORM: Omit<AccommodationItem, 'id'> = {
  location: '',
  ownerName: '',
  contactNumber: '',
  advance: 0,
  rent: 0,
  roomsCount: 1,
  imageUrl: '',
  mapUrl: '',
};

const DONUT_COLORS = ['#1d4ed8', '#2563eb', '#0ea5e9', '#14b8a6', '#6366f1', '#f59e0b'];

/**
 * Downscales uploaded photos via offscreen canvas to protect localStorage quota
 * while preserving crisp architectural detail inside cards.
 */
function readAndCompressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function LocationPhoto({
  src,
  alt,
  className,
}: {
  src?: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-blue-100 via-sky-100 to-indigo-100 text-blue-700 dark:from-slate-800 dark:via-slate-800 dark:to-slate-900 dark:text-blue-400 ${className}`}
      >
        <Building2 className="h-8 w-8 opacity-75" aria-hidden="true" />
        <span className="mt-1.5 px-2 text-center text-[11px] font-medium opacity-80">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function AccommodationPanel({
  orgLabel,
  items,
  grandTotal,
  activeMonthsCount,
  onAdd,
  onUpdate,
  onDelete,
  onNotify,
}: AccommodationPanelProps) {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [sortBy, setSortBy] = useState<'default' | 'rent' | 'perRoom'>('default');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<AccommodationItem, 'id'>>(EMPTY_FORM);
  const [pendingUploadItem, setPendingUploadItem] = useState<AccommodationItem | null>(null);

  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const modalCameraInputRef = useRef<HTMLInputElement | null>(null);
  const cardPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const cardCameraInputRef = useRef<HTMLInputElement | null>(null);

  const sortedItems = [...items].sort((a, b) => {
    if (sortBy === 'rent') return b.rent - a.rent;
    if (sortBy === 'perRoom') {
      const pa = a.roomsCount > 0 ? a.rent / a.roomsCount : 0;
      const pb = b.roomsCount > 0 ? b.rent / b.roomsCount : 0;
      return pb - pa;
    }
    return 0;
  });

  const totalAdvance = items.reduce((sum, i) => sum + i.advance, 0);
  const totalMonthlyRent = items.reduce((sum, i) => sum + i.rent, 0);
  const totalRooms = items.reduce((sum, i) => sum + i.roomsCount, 0);
  const avgPerRoom = totalRooms > 0 ? totalMonthlyRent / totalRooms : 0;

  const avgMonthlyTurnover =
    activeMonthsCount > 0 ? grandTotal.turnover / activeMonthsCount : 0;
  const rentPctOfAvgTurnover = calcSafePct(totalMonthlyRent, avgMonthlyTurnover);

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: AccommodationItem) => {
    setEditingId(item.id);
    setForm({
      location: item.location,
      ownerName: item.ownerName,
      contactNumber: item.contactNumber,
      advance: item.advance,
      rent: item.rent,
      roomsCount: item.roomsCount,
      imageUrl: item.imageUrl ?? '',
      mapUrl: item.mapUrl ?? '',
    });
    setModalOpen(true);
  };

  const triggerCardUpload = (item: AccommodationItem, mode: 'file' | 'camera') => {
    setPendingUploadItem(item);
    window.setTimeout(() => {
      if (mode === 'camera') {
        cardCameraInputRef.current?.click();
      } else {
        cardPhotoInputRef.current?.click();
      }
    }, 0);
  };

  const handleCardPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = pendingUploadItem;
    e.target.value = '';
    if (!file || !target) return;
    try {
      const compressed = await readAndCompressImage(file);
      onUpdate({ ...target, imageUrl: compressed });
      onNotify(`Updated current house photo for ${target.location}.`);
    } catch {
      onNotify('Could not load the selected photo. Please try another image.');
    } finally {
      setPendingUploadItem(null);
    }
  };

  const handleModalPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await readAndCompressImage(file);
      setForm((prev) => ({ ...prev, imageUrl: compressed }));
    } catch {
      onNotify('Could not process that image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.location.trim() || !form.ownerName.trim()) return;
    const cleanedForm = {
      ...form,
      location: form.location.trim(),
      ownerName: form.ownerName.trim(),
      contactNumber: form.contactNumber.trim(),
      mapUrl: (form.mapUrl ?? '').trim(),
    };
    if (editingId) {
      onUpdate({ id: editingId, ...cleanedForm });
      onNotify(`Updated accommodation at ${cleanedForm.location}.`);
    } else {
      onAdd(cleanedForm);
      onNotify(`Added accommodation at ${cleanedForm.location}.`);
    }
    setModalOpen(false);
  };

  const handleExportCsv = () => {
    const csv = exportAccommodationsToCsv(orgLabel, items);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orgLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_Staff_Accommodation_Details.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Exported Staff Accommodation CSV.');
  };

  const maxRent = Math.max(1, ...items.map((i) => i.rent));
  const donutRadius = 40;
  const donutCirc = 2 * Math.PI * donutRadius;
  let donutOffset = 0;

  return (
    <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-sky-50 via-blue-50/70 to-indigo-50/75 p-5 sm:p-6 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950">
      {/* Hidden shared inputs for direct card photo uploads */}
      <input
        ref={cardPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleCardPhotoSelected}
        className="hidden"
      />
      <input
        ref={cardCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleCardPhotoSelected}
        className="hidden"
      />

      {/* Top Action & Filter Strip */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Staff Accommodation Locations — {orgLabel}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {items.length} active properties · {totalRooms} rooms · Monthly rent{' '}
            <span className="font-mono font-semibold text-blue-800 dark:text-blue-400 tabular-nums">
              {formatINR(totalMonthlyRent, false)}
            </span>{' '}
            ({formatPct(rentPctOfAvgTurnover, 2)} of avg sales)
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-blue-100 bg-white/80 p-1 dark:border-slate-800 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'cards'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Location Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'table'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Ledger Table
            </button>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'default' | 'rent' | 'perRoom')}
            aria-label="Sort accommodations"
            className="rounded-xl border border-blue-100 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="default">Sort: Sheet Order</option>
            <option value="rent">Sort: Highest Rent</option>
            <option value="perRoom">Sort: Per Room Cost</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-100 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Location</span>
          </button>
        </div>
      </div>

      {/* Empty State for branches without properties yet (e.g. Jayam Branch 1) */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-blue-200 bg-white/90 px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
            No staff accommodations recorded for {orgLabel}
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Add staff quarters with rent, security advance, room count, current house photos, and Google Maps directions links.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add First Location</span>
          </button>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sortedItems.map((item, idx) => {
            const perRoom = item.roomsCount > 0 ? item.rent / item.roomsCount : 0;
            const mapsHref = buildGoogleMapsLink(item.location, item.mapUrl);
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-blue-100/90 bg-white transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <LocationPhoto
                    src={item.imageUrl}
                    alt={`${item.location} staff accommodation`}
                    className="h-full w-full object-cover"
                  />

                  {/* Direct current house photo upload / camera controls */}
                  <div className="no-print absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent px-3 pb-2.5 pt-8">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerCardUpload(item, 'file')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-slate-900 shadow-xs transition-colors hover:bg-white whitespace-nowrap"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                        <span>Upload Pic</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerCardUpload(item, 'camera')}
                        aria-label={`Take current photo for ${item.location}`}
                        title="Take current photo with camera"
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900/85 px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-slate-900 whitespace-nowrap"
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Camera</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {item.location}
                      </h3>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{item.ownerName}</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-medium text-slate-400 tabular-nums shrink-0">
                      #{idx + 1}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{item.contactNumber || 'No contact'}</span>
                    </div>

                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-print inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2 py-1 text-[11px] font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap shrink-0"
                    >
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Open in Maps</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 border-y border-slate-100 py-2.5 text-xs dark:border-slate-800">
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Advance</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCompactINR(item.advance)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Rooms</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {item.roomsCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Per Room</div>
                      <div className="mt-0.5 font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                        {formatINR(perRoom, false)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Monthly Rent</div>
                      <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatINR(item.rent, false)}
                      </div>
                    </div>

                    <div className="no-print flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(item.id);
                          onNotify(`Removed ${item.location}.`);
                        }}
                        aria-label={`Delete ${item.location}`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">S.No</th>
                  <th scope="col" className="px-3 py-3 whitespace-nowrap">Location</th>
                  <th scope="col" className="px-3 py-3 whitespace-nowrap">Owner Name</th>
                  <th scope="col" className="px-3 py-3 whitespace-nowrap">Contact No</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Advance</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Rent / Mo</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Rooms</th>
                  <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Per Room Rent</th>
                  <th scope="col" className="no-print px-3 py-3 text-center whitespace-nowrap">Maps</th>
                  <th scope="col" className="no-print px-3 py-3 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedItems.map((item, idx) => {
                  const perRoom = item.roomsCount > 0 ? item.rent / item.roomsCount : 0;
                  const mapsHref = buildGoogleMapsLink(item.location, item.mapUrl);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <LocationPhoto
                            src={item.imageUrl}
                            alt={item.location}
                            className="h-8 w-10 rounded-md object-cover shrink-0"
                          />
                          <span>{item.location}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {item.ownerName}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {item.contactNumber}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                        {formatINR(item.advance, true)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {formatINR(item.rent, true)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {item.roomsCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-blue-700 dark:text-blue-400 tabular-nums whitespace-nowrap">
                        {formatINR(perRoom, true)}
                      </td>
                      <td className="no-print px-3 py-2 text-center whitespace-nowrap">
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                        >
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          <span>Map</span>
                        </a>
                      </td>
                      <td className="no-print px-3 py-2 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            aria-label={`Edit ${item.location}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(item.id);
                              onNotify(`Removed ${item.location}.`);
                            }}
                            aria-label={`Delete ${item.location}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-900 text-white dark:border-slate-700 dark:bg-slate-950">
                  <th scope="row" colSpan={4} className="px-4 py-3 text-left font-semibold">
                    Total
                  </th>
                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {formatINR(totalAdvance, true)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {formatINR(totalMonthlyRent, true)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {totalRooms}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                    {formatINR(avgPerRoom, true)}
                  </td>
                  <td className="no-print px-3 py-3" colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Lower Analytics Split Row */}
      {items.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Rent & Room Overview Ring */}
          <div className="lg:col-span-4 rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Rent & Room Overview
            </h3>
            <div className="mt-4 flex items-center justify-center">
              <div className="relative h-36 w-36">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    className="stroke-slate-100 dark:stroke-slate-800"
                    strokeWidth="11"
                  />
                  {totalMonthlyRent > 0 &&
                    items.map((item, i) => {
                      const seg = (item.rent / totalMonthlyRent) * donutCirc;
                      const off = -donutOffset;
                      donutOffset += seg;
                      return (
                        <circle
                          key={item.id}
                          cx="50"
                          cy="50"
                          r={donutRadius}
                          fill="none"
                          stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
                          strokeWidth="11"
                          strokeDasharray={`${seg} ${donutCirc}`}
                          strokeDashoffset={off}
                        />
                      );
                    })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {totalRooms}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Total Rooms</span>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center text-xs dark:border-slate-800">
              <div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatCompactINR(totalAdvance)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Advance</div>
              </div>
              <div>
                <div className="font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {formatCompactINR(totalMonthlyRent)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Rent / Mo</div>
              </div>
              <div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatINR(avgPerRoom, false)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Avg / Room</div>
              </div>
            </div>
          </div>

          {/* Location Breakdown List with Photo Thumbnails */}
          <div className="lg:col-span-5 rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cost by Accommodation Location
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatINR(totalMonthlyRent, false)}/mo
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {sortedItems.map((item) => {
                const pct = Math.round((item.rent / maxRent) * 100);
                return (
                  <div key={item.id} className="flex items-center gap-3">
                    <LocationPhoto
                      src={item.imageUrl}
                      alt={item.location}
                      className="h-9 w-12 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 leading-snug">
                          {item.location}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                          {formatINR(item.rent, false)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-blue-700 dark:bg-blue-500"
                          style={{ width: `${item.rent > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Highlight Summary Card */}
          <div className="lg:col-span-3 flex flex-col justify-between rounded-2xl bg-blue-700 p-5 text-white dark:bg-blue-800">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-blue-100">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Annual Accommodation Budget</span>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums">
                {formatINR(totalMonthlyRent * 12, false)}
              </div>
              <p className="mt-1 text-xs text-blue-100">
                12-month projected rent across {items.length} {orgLabel} staff quarters.
              </p>
            </div>

            <div className="mt-6 space-y-2 border-t border-blue-600 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-blue-100">Total Security Deposit</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(totalAdvance, false)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-blue-100">Rent % of Avg Sales</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatPct(rentPctOfAvgTurnover, 2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Property Modal with Photo Upload + Camera + Google Maps URL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="acc-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 id="acc-modal-title" className="text-base font-semibold text-slate-900 dark:text-white">
                {editingId ? 'Edit Accommodation' : 'Add Staff Accommodation'}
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

            <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
              {/* Photo Preview + Upload / Camera */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Current House Photo
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => modalCameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Take Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => modalPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{form.imageUrl ? 'Replace' : 'Upload'}</span>
                    </button>
                  </div>
                  <input
                    ref={modalPhotoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleModalPhotoSelected}
                    className="hidden"
                  />
                  <input
                    ref={modalCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleModalPhotoSelected}
                    className="hidden"
                  />
                </div>
                <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                  <LocationPhoto
                    src={form.imageUrl}
                    alt={form.location || 'Location preview'}
                    className="h-36 w-full object-cover"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Accommodation Location
                </label>
                <input
                  type="text"
                  required
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="e.g. ARRIKAMEDU"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Google Maps Location Link
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="url"
                    value={form.mapUrl ?? ''}
                    onChange={(e) => setForm({ ...form, mapUrl: e.target.value })}
                    placeholder="https://maps.google.com/?q=..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <a
                    href={buildGoogleMapsLink(form.location || 'Avadi Chennai', form.mapUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Preview location in Google Maps"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Test</span>
                  </a>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Leave blank to auto-search Google Maps using the location name.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Owner Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.ownerName}
                    onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    placeholder="e.g. MR.PRAKASH"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Contact Number
                  </label>
                  <input
                    type="text"
                    value={form.contactNumber}
                    onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                    placeholder="10-digit mobile"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Advance (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.advance || ''}
                    onChange={(e) =>
                      setForm({ ...form, advance: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-right font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Rent (₹/mo)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.rent || ''}
                    onChange={(e) =>
                      setForm({ ...form, rent: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-right font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Rooms
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.roomsCount}
                    onChange={(e) =>
                      setForm({ ...form, roomsCount: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-right font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                <span className="text-slate-600 dark:text-slate-400">Calculated Per Room Rent</span>
                <span className="font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {formatINR(form.roomsCount > 0 ? form.rent / form.roomsCount : 0, true)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  {editingId ? 'Save Changes' : 'Add Location'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
