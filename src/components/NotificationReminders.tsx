import {
  AlertCircle,
  ArrowRight,
  Bell,
  Car,
  Check,
  CheckCircle2,
  Plus,
  Settings2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { NavSection, ReminderRule, VehicleRecord } from '../types/salary';

export const DEFAULT_REMINDER_RULES: ReminderRule[] = [
  {
    id: 'rem-eb-03',
    title: 'EB Consumption Bill',
    description: 'Upload and verify monthly EB meter charges (Excel / PDF).',
    dayOfMonth: 3,
    leadDays: 3,
    targetSection: 'eb',
    enabled: true,
    isDefault: true,
    completedPeriods: [],
  },
  {
    id: 'rem-staff-sal-03',
    title: 'Staff Salary Details',
    description: 'Enter and confirm monthly Staff Salary details.',
    dayOfMonth: 3,
    leadDays: 3,
    targetSection: 'ledger',
    enabled: true,
    isDefault: true,
    completedPeriods: [],
  },
  {
    id: 'rem-turnover-12',
    title: 'Turnover Entry',
    description: 'Record final monthly sales turnover.',
    dayOfMonth: 12,
    leadDays: 4,
    targetSection: 'ledger',
    enabled: true,
    isDefault: true,
    completedPeriods: [],
  },
  {
    id: 'rem-workers-sal-12',
    title: 'Bengali & Bihari Salary',
    description: 'Finalize Bengali & Bihari workforce salary entries.',
    dayOfMonth: 12,
    leadDays: 4,
    targetSection: 'ledger',
    enabled: true,
    isDefault: true,
    completedPeriods: [],
  },
];

export type ReminderStatus = 'completed' | 'overdue' | 'due-today' | 'due-soon' | 'scheduled';

export interface EvaluatedReminder {
  rule: ReminderRule;
  status: ReminderStatus;
  daysDiff: number;
  periodKey: string;
  dueDateLabel: string;
}

export function getCurrentPeriodKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getOrdinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function evaluateReminders(rules: ReminderRule[], now = new Date()): EvaluatedReminder[] {
  const periodKey = getCurrentPeriodKey(now);
  const monthShort = now.toLocaleString('en-IN', { month: 'short' });
  const todayDay = now.getDate();

  const evaluated: EvaluatedReminder[] = rules
    .filter((r) => r.enabled)
    .map((rule) => {
      const done = (rule.completedPeriods ?? []).includes(periodKey);
      const diff = rule.dayOfMonth - todayDay;
      let status: ReminderStatus = 'scheduled';
      if (done) {
        status = 'completed';
      } else if (diff < 0) {
        status = 'overdue';
      } else if (diff === 0) {
        status = 'due-today';
      } else if (diff <= rule.leadDays) {
        status = 'due-soon';
      }
      return {
        rule,
        status,
        daysDiff: diff,
        periodKey,
        dueDateLabel: `${getOrdinal(rule.dayOfMonth)} ${monthShort}`,
      };
    });

  const order: Record<ReminderStatus, number> = {
    overdue: 0,
    'due-today': 1,
    'due-soon': 2,
    scheduled: 3,
    completed: 4,
  };

  return evaluated.sort((a, b) => {
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return a.rule.dayOfMonth - b.rule.dayOfMonth;
  });
}

export interface VehicleExpiryAlert {
  id: string;
  vehicleId: string;
  regNo: string;
  model: string;
  docType: 'Insurance Policy' | 'PUC Certificate' | 'FC (Fitness)' | 'Road Tax' | 'Driver License';
  docNumber: string;
  expiryDate: string;
  daysDiff: number;
  status: 'overdue' | 'due-today' | 'due-soon';
}

export function evaluateVehicleExpiryAlerts(
  vehicles: VehicleRecord[] = [],
  warnDays = 30,
  now = new Date()
): VehicleExpiryAlert[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const alerts: VehicleExpiryAlert[] = [];

  for (const v of vehicles) {
    const checks: Array<{
      key: string;
      docType: VehicleExpiryAlert['docType'];
      docNumber: string;
      expiryDate: string;
    }> = [
      { key: 'ins', docType: 'Insurance Policy', docNumber: v.insurance.number, expiryDate: v.insurance.expiryDate },
      { key: 'puc', docType: 'PUC Certificate', docNumber: v.puc.number, expiryDate: v.puc.expiryDate },
      { key: 'fc', docType: 'FC (Fitness)', docNumber: v.fc.number, expiryDate: v.fc.expiryDate },
      { key: 'tax', docType: 'Road Tax', docNumber: v.roadTax.number, expiryDate: v.roadTax.expiryDate },
      { key: 'dl', docType: 'Driver License', docNumber: v.driver.licenseNo, expiryDate: v.driver.licenseExpiry },
    ];

    for (const c of checks) {
      if (!c.expiryDate) continue;
      const target = new Date(c.expiryDate + 'T00:00:00');
      if (Number.isNaN(target.getTime())) continue;
      const diff = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diff <= warnDays) {
        alerts.push({
          id: `${v.id}-${c.key}`,
          vehicleId: v.id,
          regNo: v.regNo,
          model: v.model,
          docType: c.docType,
          docNumber: c.docNumber,
          expiryDate: c.expiryDate,
          daysDiff: diff,
          status: diff < 0 ? 'overdue' : diff === 0 ? 'due-today' : 'due-soon',
        });
      }
    }
  }

  return alerts.sort((a, b) => a.daysDiff - b.daysDiff);
}

export function countActionableReminders(rules: ReminderRule[], vehicles: VehicleRecord[] = []): number {
  const ruleCount = evaluateReminders(rules).filter(
    (e) => e.status === 'overdue' || e.status === 'due-today' || e.status === 'due-soon'
  ).length;
  const vehCount = evaluateVehicleExpiryAlerts(vehicles, 30).length;
  return ruleCount + vehCount;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  ledger: 'Monthly Ledger',
  departments: 'Category Split',
  accommodation: 'Accommodation',
  eb: 'EB Consumption',
  canteen: 'Canteen Expenses',
  vehicles: 'Vehicle Tracker',
  admin: 'Admin & Suppliers',
  notes: 'Sticky Notes',
  data: 'Import & Rules',
};

interface RemindersBannerProps {
  rules: ReminderRule[];
  vehicles?: VehicleRecord[];
  onToggleDone: (ruleId: string, periodKey: string) => void;
  onNavigate: (section: NavSection) => void;
  onOpenSettings: () => void;
}

export function RemindersDashboardBanner({
  rules,
  vehicles = [],
  onToggleDone,
  onNavigate,
  onOpenSettings,
}: RemindersBannerProps) {
  const evaluated = useMemo(() => evaluateReminders(rules), [rules]);
  const vehicleAlerts = useMemo(() => evaluateVehicleExpiryAlerts(vehicles, 30), [vehicles]);

  if (evaluated.length === 0 && vehicleAlerts.length === 0) return null;

  const doneCount = evaluated.filter((e) => e.status === 'completed').length;

  return (
    <section
      aria-label="Monthly Reminders"
      className="mb-5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-bold text-[#0f1e36] dark:text-white whitespace-nowrap shrink-0">
          <Bell className="h-3.5 w-3.5 text-slate-500 dark:text-[#c4f934]" aria-hidden="true" />
          <span>Reminders</span>
          <span className="font-mono font-medium text-slate-400 tabular-nums">
            ({doneCount}/{evaluated.length})
          </span>
        </span>

        {evaluated.map(({ rule, status, daysDiff, periodKey }) => {
          const isDone = status === 'completed';
          const isOverdue = status === 'overdue';
          const isToday = status === 'due-today';
          const isSoon = status === 'due-soon';

          const dotClass = isDone
            ? 'bg-emerald-500'
            : isOverdue
            ? 'bg-red-500'
            : isToday
            ? 'bg-amber-500'
            : isSoon
            ? 'bg-lime-500'
            : 'bg-slate-300';

          const chipClass = isDone
            ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
            : isOverdue
            ? 'border-red-200/80 bg-red-50/70 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
            : isToday
            ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300'
            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200';

          const hint = isDone
            ? 'Done'
            : isOverdue
            ? `${Math.abs(daysDiff)}d late`
            : isToday
            ? 'Today'
            : `Every ${getOrdinal(rule.dayOfMonth)}`;

          return (
            <div
              key={rule.id}
              className={`inline-flex items-center gap-1.5 rounded-full border pl-2 pr-1 py-1 text-[11px] font-medium transition-colors ${chipClass}`}
            >
              <button
                type="button"
                onClick={() => onToggleDone(rule.id, periodKey)}
                title={isDone ? 'Mark pending' : 'Mark done for this month'}
                aria-label={`${isDone ? 'Undo' : 'Complete'} ${rule.title}`}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full hover:bg-black/10"
              >
                {isDone ? (
                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate(rule.targetSection)}
                className={`whitespace-nowrap hover:underline ${isDone ? 'line-through opacity-75' : ''}`}
              >
                {rule.title}
              </button>

              <span className="rounded-full bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums dark:bg-slate-900/60 dark:text-slate-300 whitespace-nowrap">
                {hint}
              </span>
            </div>
          );
        })}
        {vehicleAlerts.slice(0, 4).map((va) => {
          const isLate = va.status === 'overdue';
          const isToday = va.status === 'due-today';
          const badge = isLate
            ? `${Math.abs(va.daysDiff)}d exp`
            : isToday
            ? 'Today'
            : `${va.daysDiff}d left`;
          return (
            <button
              key={va.id}
              type="button"
              onClick={() => onNavigate('vehicles')}
              className={`inline-flex items-center gap-1.5 rounded-full border pl-2 pr-1.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                isLate
                  ? 'border-red-200 bg-red-50/90 text-red-800 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-amber-200 bg-amber-50/90 text-amber-900 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
              }`}
              title={`${va.regNo} ${va.docType} expiry: ${va.expiryDate}`}
            >
              <Car className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                {va.regNo} · {va.docType.replace(' Certificate', '').replace(' Policy', '').replace(' (Fitness)', '')}
              </span>
              <span className="rounded-full bg-white/85 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums dark:bg-slate-900/60">
                {badge}
              </span>
            </button>
          );
        })}

        {vehicleAlerts.length > 4 && (
          <button
            type="button"
            onClick={() => onNavigate('vehicles')}
            className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-bold text-red-800 hover:bg-red-100 whitespace-nowrap"
          >
            +{vehicleAlerts.length - 4} more vehicle alerts
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenSettings}
        className="no-print inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-[#0f1e36] dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
      >
        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Manage</span>
      </button>
    </section>
  );
}

interface RemindersDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  rules: ReminderRule[];
  vehicles?: VehicleRecord[];
  onSaveRules: (next: ReminderRule[]) => void;
  onToggleDone: (ruleId: string, periodKey: string) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

export function RemindersAutomationDrawer({
  isOpen,
  onClose,
  rules,
  vehicles = [],
  onSaveRules,
  onToggleDone,
  onNavigate,
  onNotify,
}: RemindersDrawerProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({
    title: '',
    description: '',
    dayOfMonth: '5',
    leadDays: '3',
    targetSection: 'ledger' as NavSection,
  });

  const evaluated = useMemo(() => evaluateReminders(rules), [rules]);
  const vehicleAlerts = useMemo(() => evaluateVehicleExpiryAlerts(vehicles, 30), [vehicles]);

  if (!isOpen) return null;

  const handleBrowserNotify = async () => {
    try {
      if (typeof Notification === 'undefined') {
        onNotify('Browser notifications are not supported in this window.');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        const urgent = evaluated.filter(
          (e) => e.status === 'overdue' || e.status === 'due-today'
        );
        const bodyParts: string[] = [];
        if (urgent.length > 0) {
          bodyParts.push(`${urgent.length} monthly task(s): ${urgent.map((u) => u.rule.title).join(', ')}`);
        }
        if (vehicleAlerts.length > 0) {
          bodyParts.push(
            `${vehicleAlerts.length} vehicle expiry alert(s): ${vehicleAlerts
              .slice(0, 3)
              .map((v) => `${v.regNo} ${v.docType}`)
              .join(', ')}`
          );
        }
        new Notification('HR Ledger Reminder', {
          body:
            bodyParts.length > 0
              ? bodyParts.join(' | ')
              : 'All monthly reminders & vehicle policies are up to date.',
        });
        onNotify('Test alert sent.');
      } else {
        onNotify('Browser notification permission was blocked.');
      }
    } catch {
      onNotify('In-app reminders remain active.');
    }
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const day = Math.min(28, Math.max(1, Number(draft.dayOfMonth) || 1));
    const lead = Math.min(14, Math.max(0, Number(draft.leadDays) || 3));
    const next: ReminderRule = {
      id: `rem-custom-${Date.now()}`,
      title: draft.title.trim(),
      description: draft.description.trim() || `Every ${getOrdinal(day)} of the month.`,
      dayOfMonth: day,
      leadDays: lead,
      targetSection: draft.targetSection,
      enabled: true,
      completedPeriods: [],
    };
    onSaveRules([...rules, next]);
    setDraft({
      title: '',
      description: '',
      dayOfMonth: '5',
      leadDays: '3',
      targetSection: 'ledger',
    });
    setAdding(false);
    onNotify(`Added reminder: ${next.title} (Every ${getOrdinal(day)}).`);
  };

  const updateRule = (id: string, patch: Partial<ReminderRule>) => {
    onSaveRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const deleteRule = (id: string) => {
    onSaveRules(rules.filter((r) => r.id !== id));
    onNotify('Removed reminder.');
  };

  const periodKey = getCurrentPeriodKey();

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Monthly Reminders"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-[#f8fafc] shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f3f6fb] text-[#0f1e36] dark:bg-slate-800 dark:text-[#c4f934]">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#0f1e36] dark:text-white leading-none">
                Monthly Reminders
              </h2>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Simple recurring monthly alerts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reminders"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={handleBrowserNotify}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Test Alert</span>
          </button>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0f1e36] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a2f52]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Reminder</span>
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {vehicleAlerts.length > 0 && (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-3.5 dark:border-red-900/60 dark:bg-red-950/25">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-red-900 dark:text-red-300">
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Vehicle Policy &amp; PUC Expiry Alerts ({vehicleAlerts.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('vehicles');
                    onClose();
                  }}
                  className="text-[11px] font-semibold text-red-800 hover:underline dark:text-red-300 whitespace-nowrap"
                >
                  Open Tracker →
                </button>
              </div>
              <div className="space-y-1.5">
                {vehicleAlerts.map((va) => {
                  const isLate = va.status === 'overdue';
                  const isToday = va.status === 'due-today';
                  const label = isLate
                    ? `Expired ${Math.abs(va.daysDiff)}d ago`
                    : isToday
                    ? 'Expires Today'
                    : `Due in ${va.daysDiff}d`;
                  return (
                    <button
                      key={va.id}
                      type="button"
                      onClick={() => {
                        onNavigate('vehicles');
                        onClose();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-red-200/70 bg-white px-2.5 py-2 text-left hover:bg-red-50/40 dark:border-red-900/40 dark:bg-slate-900"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#0f1e36] dark:text-white">
                          {va.regNo} · {va.docType}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {va.model} · Exp: {va.expiryDate}
                          {va.docNumber ? ` · ${va.docNumber}` : ''}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          isLate || isToday
                            ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {adding && (
            <form
              onSubmit={handleAddRule}
              className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Reminder title (e.g. Canteen Upload)"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-slate-500">Day (1–28)</label>
                  <input
                    type="number"
                    min="1"
                    max="28"
                    value={draft.dayOfMonth}
                    onChange={(e) => setDraft({ ...draft, dayOfMonth: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-slate-500">Warn Days</label>
                  <input
                    type="number"
                    min="0"
                    max="14"
                    value={draft.leadDays}
                    onChange={(e) => setDraft({ ...draft, leadDays: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-slate-500">Page</label>
                  <select
                    value={draft.targetSection}
                    onChange={(e) =>
                      setDraft({ ...draft, targetSection: e.target.value as NavSection })
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {(Object.keys(SECTION_LABELS) as NavSection[]).map((sec) => (
                      <option key={sec} value={sec}>
                        {SECTION_LABELS[sec]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0f1e36] px-3 py-1 text-xs font-semibold text-white"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {rules.map((rule) => {
            const done = (rule.completedPeriods ?? []).includes(periodKey);
            return (
              <div
                key={rule.id}
                className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                      aria-label={`Enable ${rule.title}`}
                      className="mt-0.5 h-4 w-4 rounded accent-[#0f1e36]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0f1e36] dark:text-white">
                        {rule.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {rule.description}
                      </div>
                    </div>
                  </div>
                  {!rule.isDefault && (
                    <button
                      type="button"
                      onClick={() => deleteRule(rule.id)}
                      aria-label={`Delete ${rule.title}`}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pl-6 pt-2.5 text-[11px] dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Day</span>
                    <input
                      type="number"
                      min="1"
                      max="28"
                      value={rule.dayOfMonth}
                      onChange={(e) =>
                        updateRule(rule.id, {
                          dayOfMonth: Math.min(28, Math.max(1, Number(e.target.value) || 1)),
                        })
                      }
                      aria-label={`${rule.title} day of month`}
                      className="w-12 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-[#0f1e36] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => onToggleDone(rule.id, periodKey)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold ${
                        done
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{done ? 'Done' : 'Mark Done'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(rule.targetSection);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#0f1e36] hover:underline dark:text-[#c4f934]"
                  >
                    <span>{SECTION_LABELS[rule.targetSection]}</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
