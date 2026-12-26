import {
  BarChart3,
  Bell,
  Building2,
  Car,
  Download,
  FileSpreadsheet,
  FolderArchive,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  PieChart,
  Plus,
  Search,
  Settings2,
  Sun,
  Users,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ComputedMonthRow,
  NavSection,
  OrgScope,
  ThresholdSettings,
} from '../types/salary';
import { formatCompactINR, formatPct } from '../utils/formatters';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarNavProps {
  activeScope: OrgScope;
  onSelectScope: (scope: OrgScope) => void;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  activeFy: string;
  fyOptions: string[];
  onSelectFy: (fy: string) => void;
  grandTotal: ComputedMonthRow;
  settings: ThresholdSettings;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenEditor: () => void;
  onOpenNotepad: () => void;
  noteCount?: number;
  onOpenReminders: () => void;
  reminderCount?: number;
  onExportCsv: () => void;
  userEmail?: string;
  onSignOut: () => void;
  mobileOpen: boolean;
  onSetMobileOpen: (open: boolean) => void;
}

const NAV_GROUPS: Array<{
  heading: string;
  items: Array<{ id: NavSection; label: string; Icon: typeof BarChart3 }>;
}> = [
  {
    heading: 'Main',
    items: [
      { id: 'overview', label: 'Overview', Icon: BarChart3 },
      { id: 'departments', label: 'Category Split', Icon: PieChart },
      { id: 'ledger', label: 'Monthly Ledger', Icon: FileSpreadsheet },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { id: 'accommodation', label: 'Staff Accommodation', Icon: Building2 },
      { id: 'eb', label: 'EB Consumption', Icon: Zap },
      { id: 'canteen', label: 'Canteen Expenses', Icon: UtensilsCrossed },
      { id: 'vehicles', label: 'Vehicle Tracker', Icon: Car },
    ],
  },
  {
    heading: 'Admin',
    items: [
      { id: 'admin', label: 'Admin & Suppliers', Icon: Users },
      { id: 'notes', label: 'Sticky Notes', Icon: NotebookPen },
      { id: 'data', label: 'Import & Rules', Icon: Settings2 },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const SCOPE_OPTIONS: Array<{ id: OrgScope; label: string }> = [
  { id: 'group', label: 'Group' },
  { id: 'jayam', label: 'Jayam' },
  { id: 'svj', label: 'SVJ' },
];

export function SidebarNav({
  activeScope,
  onSelectScope,
  activeSection,
  onSelectSection,
  activeFy,
  fyOptions,
  onSelectFy,
  grandTotal,
  settings,
  theme,
  onToggleTheme,
  onOpenEditor,
  onOpenNotepad,
  noteCount = 0,
  onOpenReminders,
  reminderCount = 0,
  onExportCsv,
  userEmail,
  onSignOut,
  mobileOpen,
  onSetMobileOpen,
}: SidebarNavProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const brandTitle = 'HR Ledger';
  const brandSub =
    activeScope === 'group'
      ? 'Jayam & SVJ Group'
      : activeScope === 'jayam'
        ? 'Jayam Eng. · Branch 1'
        : 'SVJ Lasertech · Branch 2';

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return ALL_ITEMS.filter((item) => item.label.toLowerCase().includes(q));
  }, [searchQuery]);

  const navigate = (id: NavSection) => {
    onSelectSection(id);
    onSetMobileOpen(false);
    setSearchQuery('');
    setSearchFocused(false);
  };

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5 dark:bg-slate-900">
      <div className="space-y-5 overflow-y-auto">
        {/* Mobile drawer brand close row */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 lg:hidden dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c4f934] text-[#0f1e36] font-extrabold text-sm">
              S
            </span>
            <div>
              <div className="text-sm font-bold text-[#0f1e36] dark:text-white leading-none">
                {brandTitle}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {brandSub}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSetMobileOpen(false)}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mobile Org Switcher */}
        <div className="lg:hidden">
          <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Organization
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelectScope(opt.id);
                  onSetMobileOpen(false);
                }}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                  activeScope === opt.id
                    ? 'bg-[#0f1e36] text-white dark:bg-[#c4f934] dark:text-[#0f1e36]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grouped Navigation (MHCONNEKT Style) */}
        <nav aria-label="Workspace navigation" className="space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              <div className="px-3 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
                {group.heading}
              </div>
              <div className="mt-2 space-y-1">
                {group.items.map(({ id, label, Icon }) => {
                  const isActive = activeSection === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigate(id)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all whitespace-nowrap ${
                        isActive
                          ? 'bg-[#0f1e36] text-white shadow-xs dark:bg-[#c4f934] dark:text-[#0f1e36]'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-[#0f1e36] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Fiscal Year Selector */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            Fiscal Year
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {fyOptions.map((fy) => {
              const shortFy = fy.replace('FY ', '');
              return (
                <button
                  key={fy}
                  type="button"
                  onClick={() => onSelectFy(fy)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    activeFy === fy
                      ? 'bg-white text-[#0f1e36] shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {shortFy}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Summary & Export */}
      <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        <div className="rounded-xl border border-slate-200/80 bg-[#f3f6fb] p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{activeFy} Salary %</span>
            <span className="font-mono font-bold text-[#0f1e36] dark:text-[#c4f934] tabular-nums">
              {formatPct(grandTotal.netSalaryPct, 1)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Turnover</span>
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {formatCompactINR(grandTotal.turnover)}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Target Cap</span>
            <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
              {settings.netTargetPct}%
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onExportCsv}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0f1e36] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export CSV Report</span>
        </button>

        <a
          href="/svj-lasertech-project.zip"
          download="hr-ledger-project.zip"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0f1e36] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
        >
          <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download ZIP</span>
        </a>

        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="truncate">
            Sign out{userEmail && userEmail !== 'offline@local' ? ` (${userEmail.split('@')[0]})` : ''}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Deep Navy Top Command Bar (MHCONNEKT Style) */}
      <header className="no-print fixed inset-x-0 top-0 z-40 hidden bg-[#0f1e36] text-white shadow-sm lg:block">
        <div className="flex h-[54px] items-center justify-between gap-4 px-5 border-b border-white/10">
          {/* Left Brand Mark */}
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex items-center gap-2.5 text-left shrink-0 focus-visible:outline-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c4f934] text-[#0f1e36]">
              <Zap className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-wide text-white whitespace-nowrap">
                {brandTitle}
              </div>
              <div className="text-[10px] font-medium text-slate-300 whitespace-nowrap">
                {brandSub}
              </div>
            </div>
          </button>

          {/* Center Search Bar */}
          <div className="relative w-full max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for pages, reports, units..."
              className="w-full rounded-full border border-white/10 bg-[#1a2c4a] py-1.5 pl-9 pr-4 text-xs text-white placeholder:text-slate-400 focus:border-[#c4f934]/60 focus:outline-none"
            />
            {searchFocused && searchQuery.trim() && (
              <div className="absolute left-0 right-0 top-full mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                {searchResults.length > 0 ? (
                  searchResults.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onMouseDown={() => navigate(id)}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <Icon className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))
                ) : (
                  <div className="px-3.5 py-2.5 text-xs text-slate-500">No matching pages</div>
                )}
              </div>
            )}
          </div>

          {/* Right Controls: Org Switcher + Theme + Update */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="Select organization"
              className="flex items-center gap-1 rounded-full bg-[#1a2c4a] p-1"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={activeScope === opt.id}
                  onClick={() => onSelectScope(opt.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    activeScope === opt.id
                      ? 'bg-[#c4f934] text-[#0f1e36]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenReminders}
              aria-label="Open monthly reminders and alerts"
              title="Monthly Reminders & Alerts"
              className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#1a2c4a] text-slate-200 transition-colors hover:bg-white/15 hover:text-[#c4f934]"
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              {reminderCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-red-500 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                  {reminderCount > 9 ? '9+' : reminderCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenNotepad}
              aria-label="Open sticky notes"
              title="Sticky Notes"
              className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#1a2c4a] text-slate-200 transition-colors hover:bg-white/15 hover:text-[#fef08a]"
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
              {noteCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#fef08a] px-1 font-mono text-[9px] font-bold text-[#292507] tabular-nums">
                  {noteCount > 9 ? '9+' : noteCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#1a2c4a] text-slate-200 transition-colors hover:bg-white/15"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#c4f934] px-3.5 py-1.5 text-xs font-bold text-[#0f1e36] transition-colors hover:bg-[#d5fc64] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
              <span>{activeScope === 'group' ? 'Edit SVJ' : 'Update Month'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Strip Quick Actions (matching MHCONNEKT second navy row) */}
        <div className="flex h-[34px] items-center justify-center gap-6 px-6 text-[11px] font-medium text-slate-300">
          {[
            { id: 'overview' as NavSection, label: 'Organization Hub' },
            { id: 'ledger' as NavSection, label: 'Salary Ledger' },
            { id: 'eb' as NavSection, label: 'EB Consumption' },
            { id: 'canteen' as NavSection, label: 'Canteen Credits' },
            { id: 'vehicles' as NavSection, label: 'Vehicles' },
            { id: 'accommodation' as NavSection, label: 'Accommodation' },
            { id: 'admin' as NavSection, label: 'Admin & Suppliers' },
            { id: 'notes' as NavSection, label: 'Sticky Notes' },
          ].map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={() => navigate(link.id)}
              className={`transition-colors whitespace-nowrap ${
                activeSection === link.id
                  ? 'text-white font-semibold'
                  : 'text-slate-300/85 hover:text-white'
              }`}
            >
              {link.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => navigate('data')}
            className="inline-flex items-center gap-1 font-semibold text-[#c4f934] hover:text-[#d8ff66] whitespace-nowrap"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>Import Excel / PDF</span>
          </button>
        </div>
      </header>

      {/* Desktop Fixed White Left Sidebar below Top Bar */}
      <aside className="no-print hidden lg:fixed lg:bottom-0 lg:left-0 lg:top-[88px] lg:z-30 lg:block lg:w-60 lg:border-r lg:border-slate-200 dark:lg:border-slate-800">
        {sidebarBody}
      </aside>

      {/* Mobile Deep Navy Top Bar */}
      <div className="no-print sticky top-0 z-30 flex items-center justify-between bg-[#0f1e36] px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onSetMobileOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg border border-white/15 bg-[#1a2c4a] p-2 text-white shrink-0"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#c4f934] text-[#0f1e36] shrink-0">
            <Zap className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
          </span>
          <span className="truncate text-sm font-bold tracking-wide text-white">
            {brandTitle}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenReminders}
            aria-label="Open monthly reminders"
            className="relative rounded-lg border border-white/15 bg-[#1a2c4a] p-2 text-white"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {reminderCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-red-500 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                {reminderCount > 9 ? '9+' : reminderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenNotepad}
            aria-label="Open sticky notes"
            className="relative rounded-lg border border-white/15 bg-[#1a2c4a] p-2 text-white"
          >
            <NotebookPen className="h-4 w-4" aria-hidden="true" />
            {noteCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#fef08a] px-1 font-mono text-[9px] font-bold text-[#292507] tabular-nums">
                {noteCount > 9 ? '9+' : noteCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-lg border border-white/15 bg-[#1a2c4a] p-2 text-white"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenEditor}
            className="inline-flex items-center gap-1 rounded-lg bg-[#c4f934] px-3 py-2 text-xs font-bold text-[#0f1e36] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>Update</span>
          </button>
        </div>
      </div>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => onSetMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[82vw] border-r border-slate-200 dark:border-slate-800">
            {sidebarBody}
          </div>
        </div>
      )}
    </>
  );
}
