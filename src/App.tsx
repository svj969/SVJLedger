import { ArrowRight, Building2, UtensilsCrossed, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccommodationPanel } from './components/AccommodationPanel';
import { AdminDirectoryPanel } from './components/AdminDirectoryPanel';
import { CanteenExpensesPanel } from './components/CanteenExpensesPanel';
import { DataManagementPanel } from './components/DataManagementPanel';
import { DepartmentSplitPanel } from './components/DepartmentSplitPanel';
import { EbConsumptionPanel } from './components/EbConsumptionPanel';
import { GroupOverviewPanel } from './components/GroupOverviewPanel';
import { KpiStrip } from './components/KpiStrip';
import { AuthSession, loadAuthSession, LoginView, saveAuthSession } from './components/LoginView';
import { MonthEditorDrawer } from './components/MonthEditorDrawer';
import { MonthlyLedgerTable } from './components/MonthlyLedgerTable';
import { NotepadPanel, QuickNotepadDrawer } from './components/NotepadPanel';
import {
  countActionableReminders,
  DEFAULT_REMINDER_RULES,
  RemindersAutomationDrawer,
  RemindersDashboardBanner,
} from './components/NotificationReminders';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SidebarNav } from './components/SidebarNav';
import { TurnoverVsSalaryChart } from './components/TurnoverVsSalaryChart';
import { VehicleTrackerPanel } from './components/VehicleTrackerPanel';
import {
  AccommodationItem,
  AdminContact,
  BranchData,
  CanteenCreditEntry,
  CanteenOpeningBalances,
  CanteenUnitId,
  CompanyId,
  ComputedMonthRow,
  CustomAdminCategory,
  CustomOrganizationUnit,
  DashboardNote,
  EbConsumer,
  MonthEntry,
  NavSection,
  OrganizationStore,
  OrgScope,
  ReminderRule,
  ThresholdSettings,
  TSalaryMode,
  VehicleRecord,
} from './types/salary';
import {
  calcSafePct,
  CANTEEN_UNITS,
  COMPANY_META,
  computeGrandTotals,
  computeMonthRow,
  createBlankFyRows,
  createInitialFy2627Rows,
  createInitialJayamBranch,
  createInitialSvjBranch,
  createInitialSvjCanteenCreditsFy2627,
  createSheetTemplateFy2627Rows,
  DEFAULT_ACCOMMODATION_IMAGES,
  exportRowsToCsv,
  formatINR,
  formatPct,
  mergeBranchMonthEntries,
} from './utils/formatters';
import { checkMongoHealth, loadStoreFromMongo, saveStoreToMongo } from './utils/mongoSync';

const STORAGE_KEY = 'svj_lasertech_salary_dashboard_v1';
const THEME_KEY = 'svj_lasertech_theme_v1';

const FY_OPTIONS = ['FY 25-26', 'FY 26-27', 'FY 27-28'];

const FY_DESCRIPTORS: Record<string, string> = {
  'FY 25-26': 'Apr 2025 – Mar 2026',
  'FY 26-27': 'Apr 2026 – Mar 2027',
  'FY 27-28': 'Apr 2027 – Mar 2028',
};

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Executive Operations Dashboard',
  ledger: 'Month-Wise Salary & Turnover Ledger',
  departments: 'Workforce & Fabrication Cost Split',
  accommodation: "Staff's Accommodation Rent & Advance Expenses",
  eb: 'EB Consumption Bills — Service & Plot Report',
  canteen: 'Branch-Wise Canteen Expenses (Credit Only)',
  vehicles: 'Vehicle Tracker — Fleet & MD Vehicles',
  admin: 'Admin & Suppliers Master Directory',
  notes: 'Sticky Notes Board',
  data: 'Import, Export & Threshold Rules',
};

function createDefaultStore(): OrganizationStore {
  return {
    activeScope: 'group',
    activeFy: 'FY 26-27',
    branches: {
      jayam: createInitialJayamBranch(),
      svj: createInitialSvjBranch(),
    },
    settings: {
      netTargetPct: 25,
      categoryWarnPct: 8,
      ebTargetPct: 6,
      canteenTargetPct: 10,
      tSalaryMode: 'auto',
    },
    adminContacts: [],
    notes: [],
    reminders: DEFAULT_REMINDER_RULES,
    vehicles: [],
    customCategories: [],
    customUseCasesByCategory: {},
    customOrganizations: [],
  };
}

function hydrateBranchAccommodations(items: AccommodationItem[], defaults: AccommodationItem[]): AccommodationItem[] {
  const defaultMap = new Map(defaults.map((d) => [d.id, d]));
  return items.map((acc) => ({
    ...acc,
    imageUrl: acc.imageUrl || DEFAULT_ACCOMMODATION_IMAGES[acc.id] || '',
    mapUrl: acc.mapUrl || defaultMap.get(acc.id)?.mapUrl || '',
  }));
}

function loadStore(): OrganizationStore {
  const defaults = createDefaultStore();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    // Case 1: Already migrated OrganizationStore
    if (parsed && typeof parsed === 'object' && parsed.branches && typeof parsed.branches === 'object') {
      const org = parsed as Partial<OrganizationStore>;
      const svjDefaults = defaults.branches.svj;
      const jayamDefaults = defaults.branches.jayam;

      const parsedSvj = org.branches?.svj;
      const parsedJayam = org.branches?.jayam;

      const svj: BranchData = {
        ...svjDefaults,
        ...(parsedSvj ?? {}),
        years: {
          ...svjDefaults.years,
          ...(parsedSvj?.years ?? {}),
        },
        accommodations:
          Array.isArray(parsedSvj?.accommodations) && parsedSvj.accommodations.length > 0
            ? hydrateBranchAccommodations(parsedSvj.accommodations, svjDefaults.accommodations)
            : svjDefaults.accommodations,
        ebConsumers:
          Array.isArray(parsedSvj?.ebConsumers) && parsedSvj.ebConsumers.length > 0
            ? parsedSvj.ebConsumers
            : svjDefaults.ebConsumers,
        ebBills: {
          ...svjDefaults.ebBills,
          ...(parsedSvj?.ebBills ?? {}),
        },
        canteenEntries: {
          ...svjDefaults.canteenEntries,
          ...(parsedSvj?.canteenEntries ?? {}),
        },
        canteenOpeningBalances: {
          ...svjDefaults.canteenOpeningBalances,
          ...(parsedSvj?.canteenOpeningBalances ?? {}),
        },
      };

      // Ensure FY 26-27 SVJ canteen defaults exist if empty
      if (!svj.canteenEntries['FY 26-27']) {
        svj.canteenEntries['FY 26-27'] = createInitialSvjCanteenCreditsFy2627();
      }

      const jayam: BranchData = {
        ...jayamDefaults,
        ...(parsedJayam ?? {}),
        years: {
          ...jayamDefaults.years,
          ...(parsedJayam?.years ?? {}),
        },
        accommodations: Array.isArray(parsedJayam?.accommodations)
          ? hydrateBranchAccommodations(parsedJayam.accommodations, [])
          : [],
        ebConsumers: Array.isArray(parsedJayam?.ebConsumers) ? parsedJayam.ebConsumers : [],
        ebBills: {
          ...jayamDefaults.ebBills,
          ...(parsedJayam?.ebBills ?? {}),
        },
        canteenEntries: {
          ...jayamDefaults.canteenEntries,
          ...(parsedJayam?.canteenEntries ?? {}),
        },
        canteenOpeningBalances: {
          ...jayamDefaults.canteenOpeningBalances,
          ...(parsedJayam?.canteenOpeningBalances ?? {}),
        },
      };

      return {
        activeScope:
          org.activeScope === 'group' || org.activeScope === 'jayam' || org.activeScope === 'svj'
            ? org.activeScope
            : 'group',
        activeFy:
          org.activeFy && FY_OPTIONS.includes(org.activeFy) ? org.activeFy : defaults.activeFy,
        branches: { jayam, svj },
        settings: {
          ...defaults.settings,
          ...(org.settings ?? {}),
          canteenTargetPct: org.settings?.canteenTargetPct ?? defaults.settings.canteenTargetPct,
        },
        adminContacts: Array.isArray(org.adminContacts) ? org.adminContacts : [],
        notes: Array.isArray(org.notes) ? org.notes : [],
        reminders:
          Array.isArray(org.reminders) && org.reminders.length > 0
            ? org.reminders
            : DEFAULT_REMINDER_RULES,
        vehicles: Array.isArray(org.vehicles) ? org.vehicles : [],
        customCategories: Array.isArray(org.customCategories) ? org.customCategories : [],
        customUseCasesByCategory:
          org.customUseCasesByCategory && typeof org.customUseCasesByCategory === 'object'
            ? org.customUseCasesByCategory
            : {},
        customOrganizations: Array.isArray(org.customOrganizations) ? org.customOrganizations : [],
      };
    }

    // Case 2: Migrate legacy flat FiscalYearStore into branches.svj
    const legacy = parsed as {
      activeFy?: string;
      years?: Record<string, MonthEntry[]>;
      accommodations?: AccommodationItem[];
      ebConsumers?: EbConsumer[];
      ebBills?: Record<string, Record<string, Record<string, number>>>;
      settings?: Partial<ThresholdSettings>;
    };

    const svjDefaults = defaults.branches.svj;
    const migratedAccommodations =
      Array.isArray(legacy.accommodations) && legacy.accommodations.length > 0
        ? hydrateBranchAccommodations(legacy.accommodations, svjDefaults.accommodations)
        : svjDefaults.accommodations;

    const hasValidConsumers =
      Array.isArray(legacy.ebConsumers) &&
      legacy.ebConsumers.length > 0 &&
      typeof legacy.ebConsumers[0]?.serviceNumber === 'string' &&
      typeof legacy.ebConsumers[0]?.plotNo === 'string';

    return {
      activeScope: 'group',
      activeFy:
        legacy.activeFy && FY_OPTIONS.includes(legacy.activeFy)
          ? legacy.activeFy
          : defaults.activeFy,
      branches: {
        jayam: defaults.branches.jayam,
        svj: {
          ...svjDefaults,
          years: {
            ...svjDefaults.years,
            ...(legacy.years ?? {}),
          },
          accommodations: migratedAccommodations,
          ebConsumers: hasValidConsumers ? (legacy.ebConsumers as EbConsumer[]) : svjDefaults.ebConsumers,
          ebBills: {
            ...svjDefaults.ebBills,
            ...(legacy.ebBills ?? {}),
          },
          canteenEntries: {
            'FY 25-26': [],
            'FY 26-27': createInitialSvjCanteenCreditsFy2627(),
            'FY 27-28': [],
          },
          canteenOpeningBalances: {
            'svj-1': 104623,
            'svj-2': 12890,
          },
        },
      },
      settings: {
        ...defaults.settings,
        ...(legacy.settings ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return 'light';
}

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(loadAuthSession);
  const [store, setStore] = useState<OrganizationStore>(loadStore);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notepadOpen, setNotepadOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedMonthId, setSelectedMonthId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [mongoReady, setMongoReady] = useState(false);
  const skipNextRemoteSaveRef = useRef(true);
  const mongoLoadFailedRef = useRef(false);
  const latestStoreRef = useRef<OrganizationStore>(store);
  latestStoreRef.current = store;

  // Check if MongoDB backend is reachable on mount (with one cold-start retry) and pull initial state *before* enabling auto-save
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let ok = await checkMongoHealth();
      if (!ok && !cancelled) {
        await new Promise((r) => window.setTimeout(r, 1500));
        if (cancelled) return;
        ok = await checkMongoHealth();
      }
      if (cancelled || !ok) return;

      const result = await loadStoreFromMongo();
      if (cancelled) return;

      if (!result.ok) {
        // Never allow auto-save to overwrite MongoDB if initial GET failed/timed out!
        mongoLoadFailedRef.current = true;
        return;
      }

      const remote = result.store;
      if (remote && remote.branches) {
        const local = latestStoreRef.current;
        const defaults = createDefaultStore();
        const remoteHasVehicles = Array.isArray(remote.vehicles) && remote.vehicles.length > 0;
        const localHasVehicles = Array.isArray(local.vehicles) && local.vehicles.length > 0;
        const remoteHasContacts = Array.isArray(remote.adminContacts) && remote.adminContacts.length > 0;
        const localHasContacts = Array.isArray(local.adminContacts) && local.adminContacts.length > 0;
        const remoteHasNotes = Array.isArray(remote.notes) && remote.notes.length > 0;
        const localHasNotes = Array.isArray(local.notes) && local.notes.length > 0;

        const mergedStore: OrganizationStore = {
          ...defaults,
          ...remote,
          branches: {
            jayam: { ...defaults.branches.jayam, ...(remote.branches?.jayam ?? {}) },
            svj: { ...defaults.branches.svj, ...(remote.branches?.svj ?? {}) },
          },
          settings: { ...defaults.settings, ...(remote.settings ?? {}) },
          vehicles: remoteHasVehicles ? remote.vehicles! : local.vehicles ?? [],
          adminContacts: remoteHasContacts ? remote.adminContacts! : local.adminContacts ?? [],
          notes: remoteHasNotes ? remote.notes! : local.notes ?? [],
          reminders:
            Array.isArray(remote.reminders) && remote.reminders.length > 0
              ? remote.reminders
              : local.reminders ?? DEFAULT_REMINDER_RULES,
          customCategories: Array.isArray(remote.customCategories)
            ? remote.customCategories
            : local.customCategories ?? [],
          customUseCasesByCategory:
            remote.customUseCasesByCategory && typeof remote.customUseCasesByCategory === 'object'
              ? remote.customUseCasesByCategory
              : local.customUseCasesByCategory ?? {},
          customOrganizations: Array.isArray(remote.customOrganizations)
            ? remote.customOrganizations
            : local.customOrganizations ?? [],
        };

        const shouldPushMerged =
          (!remoteHasVehicles && localHasVehicles) ||
          (!remoteHasContacts && localHasContacts) ||
          (!remoteHasNotes && localHasNotes);

        skipNextRemoteSaveRef.current = !shouldPushMerged;
        setStore(mergedStore);
      }
      // Enable remote auto-save ONLY after initial remote load completed cleanly
      setMongoReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      setToastMsg('Browser storage limit reached. Try uploading a smaller photo.');
    }
    if (!mongoReady || mongoLoadFailedRef.current) return;
    if (skipNextRemoteSaveRef.current) {
      skipNextRemoteSaveRef.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      void saveStoreToMongo(store).then((res) => {
        if (!res.ok && res.error) {
          setToastMsg(res.error);
        }
      });
    }, 800);
    return () => window.clearTimeout(t);
  }, [store, mongoReady]);

  const notify = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3600);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const targetBranchId: CompanyId = store.activeScope === 'jayam' ? 'jayam' : 'svj';
  const orgLabel =
    store.activeScope === 'group'
      ? 'Jayam & SVJ Group'
      : `${COMPANY_META[store.activeScope].name} (${COMPANY_META[store.activeScope].branchLabel})`;

  // Active month rows (consolidated in Group mode, branch-specific otherwise)
  const activeEntries = useMemo<MonthEntry[]>(() => {
    const fy = store.activeFy;
    if (store.activeScope === 'group') {
      return mergeBranchMonthEntries(
        fy,
        store.branches.jayam.years[fy] ?? createBlankFyRows(fy, 'jayam-'),
        store.branches.svj.years[fy] ?? createBlankFyRows(fy, 'svj-')
      );
    }
    return store.branches[store.activeScope].years[fy] ?? createBlankFyRows(fy, `${store.activeScope}-`);
  }, [store.branches, store.activeFy, store.activeScope]);

  // Editable month entries for the drawer (targets active branch, or SVJ in Group mode)
  const drawerEntries = useMemo<MonthEntry[]>(() => {
    const fy = store.activeFy;
    return (
      store.branches[targetBranchId].years[fy] ?? createBlankFyRows(fy, `${targetBranchId}-`)
    );
  }, [store.branches, store.activeFy, targetBranchId]);

  const computedRows = useMemo(
    () => activeEntries.map((entry) => computeMonthRow(entry, store.settings.tSalaryMode)),
    [activeEntries, store.settings.tSalaryMode]
  );

  const grandTotal = useMemo(() => computeGrandTotals(computedRows), [computedRows]);

  // Scoped accommodations
  const scopedAccommodations = useMemo<AccommodationItem[]>(() => {
    if (store.activeScope === 'group') {
      return [...store.branches.jayam.accommodations, ...store.branches.svj.accommodations];
    }
    return store.branches[store.activeScope].accommodations;
  }, [store.branches, store.activeScope]);

  // Scoped EB consumers & merged monthly bills
  const scopedEbConsumers = useMemo<EbConsumer[]>(() => {
    if (store.activeScope === 'group') {
      return [...store.branches.jayam.ebConsumers, ...store.branches.svj.ebConsumers];
    }
    return store.branches[store.activeScope].ebConsumers;
  }, [store.branches, store.activeScope]);

  const scopedEbBills = useMemo<Record<string, Record<string, number>>>(() => {
    const fy = store.activeFy;
    if (store.activeScope !== 'group') {
      return store.branches[store.activeScope].ebBills[fy] ?? {};
    }
    const merged: Record<string, Record<string, number>> = {};
    const jBills = store.branches.jayam.ebBills[fy] ?? {};
    const sBills = store.branches.svj.ebBills[fy] ?? {};
    const months = new Set([...Object.keys(jBills), ...Object.keys(sBills)]);
    months.forEach((m) => {
      merged[m] = { ...(jBills[m] ?? {}), ...(sBills[m] ?? {}) };
    });
    return merged;
  }, [store.branches, store.activeFy, store.activeScope]);

  // Scoped canteen entries & opening balances
  const scopedCanteenEntries = useMemo<CanteenCreditEntry[]>(() => {
    const fy = store.activeFy;
    if (store.activeScope === 'group') {
      return [
        ...(store.branches.jayam.canteenEntries[fy] ?? []),
        ...(store.branches.svj.canteenEntries[fy] ?? []),
      ];
    }
    return store.branches[store.activeScope].canteenEntries[fy] ?? [];
  }, [store.branches, store.activeFy, store.activeScope]);

  const scopedOpeningBalances = useMemo<CanteenOpeningBalances>(() => {
    if (store.activeScope === 'group') {
      return {
        ...store.branches.jayam.canteenOpeningBalances,
        ...store.branches.svj.canteenOpeningBalances,
      };
    }
    return store.branches[store.activeScope].canteenOpeningBalances;
  }, [store.branches, store.activeScope]);

  const ebSummaryTotals = useMemo(() => {
    let totalEb = 0;
    for (const row of computedRows) {
      const mBills = scopedEbBills[row.month] ?? {};
      for (const c of scopedEbConsumers) {
        totalEb += mBills[c.id] ?? 0;
      }
    }
    return {
      totalEb,
      ebPct: calcSafePct(totalEb, grandTotal.turnover),
    };
  }, [computedRows, scopedEbBills, scopedEbConsumers, grandTotal.turnover]);

  const canteenTotal = useMemo(
    () => scopedCanteenEntries.reduce((s, e) => s + e.creditAmount, 0),
    [scopedCanteenEntries]
  );

  const accommodationSummary = useMemo(() => {
    const totalAdvance = scopedAccommodations.reduce((s, a) => s + a.advance, 0);
    const totalRent = scopedAccommodations.reduce((s, a) => s + a.rent, 0);
    const totalRooms = scopedAccommodations.reduce((s, a) => s + a.roomsCount, 0);
    return { totalAdvance, totalRent, totalRooms };
  }, [scopedAccommodations]);

  // Helper to locate owning branch of an accommodation / consumer ID
  const findBranchForAccommodation = (id: string): CompanyId => {
    if (store.branches.jayam.accommodations.some((a) => a.id === id)) return 'jayam';
    return 'svj';
  };

  const findBranchForConsumer = (id: string): CompanyId => {
    if (store.branches.jayam.ebConsumers.some((c) => c.id === id)) return 'jayam';
    return 'svj';
  };

  const handleUpdateField = (
    monthId: string,
    field: keyof Omit<MonthEntry, 'id' | 'month'>,
    value: number
  ) => {
    if (store.activeScope === 'group') {
      notify('Switch to Jayam or SVJ branch in the sidebar to edit monthly figures.');
      return;
    }
    const bId = store.activeScope;
    setStore((prev) => {
      const currentRows = prev.branches[bId].years[prev.activeFy] ?? [];
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [bId]: {
            ...prev.branches[bId],
            years: {
              ...prev.branches[bId].years,
              [prev.activeFy]: currentRows.map((row) =>
                row.id === monthId ? { ...row, [field]: value } : row
              ),
            },
          },
        },
      };
    });
  };

  const handleSaveMonth = (updated: MonthEntry) => {
    setStore((prev) => {
      const bId = targetBranchId;
      const currentRows = prev.branches[bId].years[prev.activeFy] ?? [];
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [bId]: {
            ...prev.branches[bId],
            years: {
              ...prev.branches[bId].years,
              [prev.activeFy]: currentRows.map((row) =>
                row.id === updated.id ? updated : row
              ),
            },
          },
        },
      };
    });
    notify(`Saved ${COMPANY_META[targetBranchId].shortName} figures for ${updated.month}.`);
  };

  const handleUpdateSettings = (next: ThresholdSettings) => {
    setStore((prev) => ({ ...prev, settings: next }));
  };

  const handleReplaceFyRows = (entries: MonthEntry[], modeOverride?: TSalaryMode) => {
    setStore((prev) => {
      const bId = targetBranchId;
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [bId]: {
            ...prev.branches[bId],
            years: {
              ...prev.branches[bId].years,
              [prev.activeFy]: entries,
            },
          },
        },
        settings: modeOverride ? { ...prev.settings, tSalaryMode: modeOverride } : prev.settings,
      };
    });
  };

  const handleAddAccommodation = (item: Omit<AccommodationItem, 'id'>) => {
    setStore((prev) => {
      const bId = targetBranchId;
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [bId]: {
            ...prev.branches[bId],
            accommodations: [
              ...prev.branches[bId].accommodations,
              { id: `acc-${bId}-${Date.now()}`, ...item },
            ],
          },
        },
      };
    });
  };

  const handleUpdateAccommodation = (updated: AccommodationItem) => {
    const owner = findBranchForAccommodation(updated.id);
    setStore((prev) => ({
      ...prev,
      branches: {
        ...prev.branches,
        [owner]: {
          ...prev.branches[owner],
          accommodations: prev.branches[owner].accommodations.map((a) =>
            a.id === updated.id ? updated : a
          ),
        },
      },
    }));
  };

  const handleDeleteAccommodation = (id: string) => {
    const owner = findBranchForAccommodation(id);
    setStore((prev) => ({
      ...prev,
      branches: {
        ...prev.branches,
        [owner]: {
          ...prev.branches[owner],
          accommodations: prev.branches[owner].accommodations.filter((a) => a.id !== id),
        },
      },
    }));
  };

  const handleUpdateEbBill = (monthLabel: string, consumerId: string, amount: number) => {
    const owner = findBranchForConsumer(consumerId);
    setStore((prev) => {
      const fyBills = prev.branches[owner].ebBills[prev.activeFy] ?? {};
      const monthBills = fyBills[monthLabel] ?? {};
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [owner]: {
            ...prev.branches[owner],
            ebBills: {
              ...prev.branches[owner].ebBills,
              [prev.activeFy]: {
                ...fyBills,
                [monthLabel]: {
                  ...monthBills,
                  [consumerId]: amount,
                },
              },
            },
          },
        },
      };
    });
  };

  const handleAddEbConsumer = (consumer: Omit<EbConsumer, 'id'>) => {
    setStore((prev) => {
      const bId = targetBranchId;
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [bId]: {
            ...prev.branches[bId],
            ebConsumers: [
              ...prev.branches[bId].ebConsumers,
              { id: `eb-${bId}-${Date.now()}`, ...consumer },
            ],
          },
        },
      };
    });
  };

  const handleDeleteEbConsumer = (consumerId: string) => {
    const owner = findBranchForConsumer(consumerId);
    setStore((prev) => ({
      ...prev,
      branches: {
        ...prev.branches,
        [owner]: {
          ...prev.branches[owner],
          ebConsumers: prev.branches[owner].ebConsumers.filter((c) => c.id !== consumerId),
        },
      },
    }));
  };

  const handleBulkImportEb = (
    updatedBills: Record<string, Record<string, number>>,
    newConsumers: EbConsumer[]
  ) => {
    setStore((prev) => {
      const bId = targetBranchId;
      const branch = prev.branches[bId];
      const existingFyBills = { ...(branch.ebBills[prev.activeFy] ?? {}) };
      Object.entries(updatedBills).forEach(([month, bills]) => {
        existingFyBills[month] = { ...(existingFyBills[month] ?? {}), ...bills };
      });
      return {
        ...prev,
        branches: {
          ...prev.branches,
          [bId]: {
            ...branch,
            ebConsumers: [...branch.ebConsumers, ...newConsumers],
            ebBills: {
              ...branch.ebBills,
              [prev.activeFy]: existingFyBills,
            },
          },
        },
      };
    });
  };

  const handleAddCanteenEntry = (entry: Omit<CanteenCreditEntry, 'id'>) => {
    handleAddManyCanteenEntries([entry]);
  };

  const handleAddManyCanteenEntries = (newEntries: Array<Omit<CanteenCreditEntry, 'id'>>) => {
    if (newEntries.length === 0) return;
    setStore((prev) => {
      const nextBranches = { ...prev.branches };
      const now = Date.now();
      newEntries.forEach((entry, idx) => {
        const owner = CANTEEN_UNITS[entry.unitId].branchId;
        const branch = nextBranches[owner];
        const fyList = branch.canteenEntries[prev.activeFy] ?? [];
        const uniqueId = `cn-${entry.unitId}-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        nextBranches[owner] = {
          ...branch,
          canteenEntries: {
            ...branch.canteenEntries,
            [prev.activeFy]: [...fyList, { id: uniqueId, ...entry }],
          },
        };
      });
      return {
        ...prev,
        branches: nextBranches,
      };
    });
  };

  const getBranchOwnerForUnit = (
    unitId: CanteenUnitId,
    customOrgs: CustomOrganizationUnit[] = store.customOrganizations ?? []
  ): CompanyId => {
    const builtIn = CANTEEN_UNITS[unitId]?.branchId;
    if (builtIn) return builtIn;
    const custom = customOrgs.find((o) => o.id === unitId);
    if (custom) return custom.branchId;
    return targetBranchId;
  };

  const handleUpdateCanteenEntry = (
    entryId: string,
    prevUnitId: CanteenUnitId,
    updated: Omit<CanteenCreditEntry, 'id'>
  ) => {
    setStore((prev) => {
      const nextBranches = { ...prev.branches };
      const newOwner = getBranchOwnerForUnit(updated.unitId, prev.customOrganizations);
      const fallbackOwner = getBranchOwnerForUnit(prevUnitId, prev.customOrganizations);

      // Remove from whichever branch currently holds entryId (handles cross-branch moves safely)
      const owners: CompanyId[] = ['jayam', 'svj'];
      let updatedInPlace = false;
      for (const bId of owners) {
        const branch = nextBranches[bId];
        const fyList = branch.canteenEntries[prev.activeFy] ?? [];
        const hasEntry = fyList.some((e) => e.id === entryId);
        if (!hasEntry) continue;

        if (bId === newOwner) {
          nextBranches[bId] = {
            ...branch,
            canteenEntries: {
              ...branch.canteenEntries,
              [prev.activeFy]: fyList.map((e) =>
                e.id === entryId ? { id: entryId, ...updated } : e
              ),
            },
          };
          updatedInPlace = true;
        } else {
          nextBranches[bId] = {
            ...branch,
            canteenEntries: {
              ...branch.canteenEntries,
              [prev.activeFy]: fyList.filter((e) => e.id !== entryId),
            },
          };
        }
      }

      if (!updatedInPlace) {
        const targetOwner = nextBranches[newOwner] ? newOwner : fallbackOwner;
        const targetBranch = nextBranches[targetOwner];
        nextBranches[targetOwner] = {
          ...targetBranch,
          canteenEntries: {
            ...targetBranch.canteenEntries,
            [prev.activeFy]: [
              ...(targetBranch.canteenEntries[prev.activeFy] ?? []),
              { id: entryId, ...updated },
            ],
          },
        };
      }

      return { ...prev, branches: nextBranches };
    });
  };

  const handleDeleteCanteenEntry = (entryId: string, unitId: CanteenUnitId) => {
    const owner = getBranchOwnerForUnit(unitId);
    setStore((prev) => {
      const nextBranches = { ...prev.branches };
      (['jayam', 'svj'] as CompanyId[]).forEach((bId) => {
        const branch = nextBranches[bId];
        const fyList = branch.canteenEntries[prev.activeFy] ?? [];
        if (bId === owner || fyList.some((e) => e.id === entryId)) {
          nextBranches[bId] = {
            ...branch,
            canteenEntries: {
              ...branch.canteenEntries,
              [prev.activeFy]: fyList.filter((e) => e.id !== entryId),
            },
          };
        }
      });
      return { ...prev, branches: nextBranches };
    });
  };

  const handleBulkImportCanteen = (
    unitId: CanteenUnitId,
    newEntries: CanteenCreditEntry[],
    replaceExisting: boolean
  ) => {
    setStore((prev) => {
      const nextBranches = { ...prev.branches };
      const grouped: Record<CompanyId, CanteenCreditEntry[]> = { jayam: [], svj: [] };
      const unitsToReplace = new Set<CanteenUnitId>();

      newEntries.forEach((entry) => {
        const owner = getBranchOwnerForUnit(entry.unitId, prev.customOrganizations);
        grouped[owner].push(entry);
        unitsToReplace.add(entry.unitId);
      });

      if (replaceExisting && unitsToReplace.size === 0) {
        unitsToReplace.add(unitId);
      }

      (['jayam', 'svj'] as CompanyId[]).forEach((owner) => {
        const incoming = grouped[owner];
        const branch = nextBranches[owner];
        const existingList = branch.canteenEntries[prev.activeFy] ?? [];
        const hasReplaceTarget =
          replaceExisting && existingList.some((e) => unitsToReplace.has(e.unitId));
        if (incoming.length === 0 && !hasReplaceTarget) return;

        const retained = replaceExisting
          ? existingList.filter((e) => !unitsToReplace.has(e.unitId))
          : existingList;

        nextBranches[owner] = {
          ...branch,
          canteenEntries: {
            ...branch.canteenEntries,
            [prev.activeFy]: [...retained, ...incoming],
          },
        };
      });

      return { ...prev, branches: nextBranches };
    });
  };

  // Custom Categories, Use Cases & Organizations (shared across Admin, Expenses & Vehicles)
  const handleAddCustomCategory = (label: string): string => {
    const clean = label.trim();
    const id = `cat-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`;
    setStore((prev) => {
      const existing = prev.customCategories ?? [];
      if (existing.some((c) => c.id === id || c.label.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      const next: CustomAdminCategory = {
        id,
        label: clean,
        shortLabel: clean.length > 18 ? clean.slice(0, 18) : clean,
        description: `Custom vendor category for ${clean}`,
      };
      return { ...prev, customCategories: [...existing, next] };
    });
    notify(`Added category "${clean}".`);
    return id;
  };

  const handleAddCustomUseCase = (categoryId: string, useCase: string) => {
    const clean = useCase.trim();
    if (!clean) return;
    setStore((prev) => {
      const map = prev.customUseCasesByCategory ?? {};
      const list = map[categoryId] ?? [];
      if (list.some((u) => u.toLowerCase() === clean.toLowerCase())) return prev;
      return {
        ...prev,
        customUseCasesByCategory: {
          ...map,
          [categoryId]: [...list, clean],
        },
      };
    });
  };

  const handleAddCustomOrganization = (label: string): string => {
    const clean = label.trim();
    const id = `org-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`;
    setStore((prev) => {
      const existing = prev.customOrganizations ?? [];
      if (existing.some((o) => o.id === id || o.label.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      const branchId: CompanyId = clean.toLowerCase().includes('jayam') ? 'jayam' : 'svj';
      const next: CustomOrganizationUnit = {
        id,
        label: clean,
        shortLabel: clean.length > 16 ? clean.slice(0, 16) : clean,
        branchId,
      };
      return { ...prev, customOrganizations: [...existing, next] };
    });
    notify(`Added organization "${clean}".`);
    return id;
  };

  const handleQuickAddSupplierFromExpenses = (name: string, useCase: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    setStore((prev) => {
      const existing = prev.adminContacts ?? [];
      if (existing.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
        return prev;
      }
      const item: AdminContact = {
        id: `adm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: 'welfare',
        branch: prev.activeScope,
        name: cleanName,
        contactPerson: '',
        phone: '',
        itemsSupplied: useCase || 'Canteen Food',
        notes: 'Added from Expenses module',
        updatedAt: new Date().toISOString(),
      };
      return { ...prev, adminContacts: [item, ...existing] };
    });
    if (useCase) handleAddCustomUseCase('welfare', useCase);
    notify(`Added "${cleanName}" to Admin & Suppliers and Expenses.`);
  };

  const handleAddVehicle = (vehicle: Omit<VehicleRecord, 'id' | 'updatedAt'>) => {
    setStore((prev) => ({
      ...prev,
      vehicles: [
        {
          ...vehicle,
          id: `veh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          updatedAt: new Date().toISOString(),
        },
        ...(prev.vehicles ?? []),
      ],
    }));
  };

  const handleUpdateVehicle = (updated: VehicleRecord) => {
    setStore((prev) => ({
      ...prev,
      vehicles: (prev.vehicles ?? []).map((v) => (v.id === updated.id ? updated : v)),
    }));
  };

  const handleDeleteVehicle = (id: string) => {
    setStore((prev) => ({
      ...prev,
      vehicles: (prev.vehicles ?? []).filter((v) => v.id !== id),
    }));
  };

  const handleBulkImportVehicles = (incoming: VehicleRecord[]) => {
    setStore((prev) => {
      const existing = [...(prev.vehicles ?? [])];
      const byReg = new Map<string, number>();
      existing.forEach((v, idx) => byReg.set(v.regNo.trim().toLowerCase(), idx));

      const toPrepend: VehicleRecord[] = [];
      for (const item of incoming) {
        const key = item.regNo.trim().toLowerCase();
        const foundIdx = byReg.get(key);
        if (foundIdx !== undefined) {
          const old = existing[foundIdx];
          existing[foundIdx] = {
            ...item,
            id: old.id,
            imageUrl: item.imageUrl || old.imageUrl,
            insurance: { ...item.insurance, imageUrl: item.insurance.imageUrl || old.insurance.imageUrl },
            puc: { ...item.puc, imageUrl: item.puc.imageUrl || old.puc.imageUrl },
            fc: { ...item.fc, imageUrl: item.fc.imageUrl || old.fc.imageUrl },
            roadTax: { ...item.roadTax, imageUrl: item.roadTax.imageUrl || old.roadTax.imageUrl },
            challans: item.challans.length > 0 ? item.challans : old.challans,
            updatedAt: new Date().toISOString(),
          };
        } else {
          toPrepend.push(item);
        }
      }

      return { ...prev, vehicles: [...toPrepend, ...existing] };
    });
  };

  const handleAddAdminContact = (item: Omit<AdminContact, 'id' | 'updatedAt'>) => {
    setStore((prev) => ({
      ...prev,
      adminContacts: [
        {
          ...item,
          id: `adm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          updatedAt: new Date().toISOString(),
        },
        ...(prev.adminContacts ?? []),
      ],
    }));
  };

  const handleUpdateAdminContact = (updated: AdminContact) => {
    setStore((prev) => ({
      ...prev,
      adminContacts: (prev.adminContacts ?? []).map((c) =>
        c.id === updated.id ? updated : c
      ),
    }));
  };

  const handleDeleteAdminContact = (id: string) => {
    setStore((prev) => ({
      ...prev,
      adminContacts: (prev.adminContacts ?? []).filter((c) => c.id !== id),
    }));
  };

  const handleBulkImportAdminContacts = (items: AdminContact[]) => {
    setStore((prev) => ({
      ...prev,
      adminContacts: [...items, ...(prev.adminContacts ?? [])],
    }));
  };

  const handleAddNote = (note: DashboardNote) => {
    setStore((prev) => ({
      ...prev,
      notes: [note, ...(prev.notes ?? [])],
    }));
  };

  const handleUpdateNote = (updated: DashboardNote) => {
    setStore((prev) => ({
      ...prev,
      notes: (prev.notes ?? []).map((n) => (n.id === updated.id ? updated : n)),
    }));
  };

  const handleDeleteNote = (id: string) => {
    setStore((prev) => ({
      ...prev,
      notes: (prev.notes ?? []).filter((n) => n.id !== id),
    }));
  };

  const handleSaveReminders = (next: ReminderRule[]) => {
    setStore((prev) => ({
      ...prev,
      reminders: next,
    }));
  };

  const handleToggleReminderDone = (ruleId: string, periodKey: string) => {
    setStore((prev) => {
      const list = prev.reminders ?? DEFAULT_REMINDER_RULES;
      return {
        ...prev,
        reminders: list.map((r) => {
          if (r.id !== ruleId) return r;
          const existing = r.completedPeriods ?? [];
          const has = existing.includes(periodKey);
          return {
            ...r,
            completedPeriods: has
              ? existing.filter((p) => p !== periodKey)
              : [...existing, periodKey],
          };
        }),
      };
    });
  };

  const handleOpenDrawerForRow = (row: ComputedMonthRow) => {
    if (store.activeScope === 'group') {
      setSelectedMonthId(drawerEntries[0]?.id ?? null);
    } else {
      setSelectedMonthId(row.id);
    }
    setDrawerOpen(true);
  };

  const handleQuickExportCsv = () => {
    const csv = exportRowsToCsv(orgLabel, store.activeFy, computedRows, grandTotal);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${orgLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_Salary_vs_Sales_${store.activeFy.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(`Exported ${orgLabel} ${store.activeFy} CSV.`);
  };

  const activeTurnoverMonthsCount = computedRows.filter((r) => r.turnover > 0).length;

  const headerTitle =
    activeSection === 'overview' && store.activeScope === 'group'
      ? 'Dual-Company Organization Dashboard'
      : activeSection === 'overview'
        ? `${COMPANY_META[store.activeScope as CompanyId].name} — Salary vs Sales %`
        : SECTION_TITLES[activeSection];

  if (!authSession) {
    return (
      <>
        <LoginView onSuccess={(session) => setAuthSession(session)} />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#f3f6fb] text-[#0f1e36] dark:bg-slate-950 dark:text-slate-100">
      <SidebarNav
        activeScope={store.activeScope}
        onSelectScope={(scope: OrgScope) =>
          setStore((prev) => ({ ...prev, activeScope: scope }))
        }
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        activeFy={store.activeFy}
        fyOptions={FY_OPTIONS}
        onSelectFy={(fy) => setStore((prev) => ({ ...prev, activeFy: fy }))}
        grandTotal={grandTotal}
        settings={store.settings}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenEditor={() => {
          setSelectedMonthId(drawerEntries[0]?.id ?? null);
          setDrawerOpen(true);
        }}
        onOpenNotepad={() => setNotepadOpen(true)}
        noteCount={(store.notes ?? []).length}
        onOpenReminders={() => setRemindersOpen(true)}
        reminderCount={countActionableReminders(store.reminders ?? DEFAULT_REMINDER_RULES, store.vehicles ?? [])}
        onExportCsv={handleQuickExportCsv}
        userEmail={authSession.email}
        onSignOut={() => {
          saveAuthSession(null);
          setAuthSession(null);
        }}
        mobileOpen={mobileMenuOpen}
        onSetMobileOpen={setMobileMenuOpen}
      />

      <div className="lg:pl-60 lg:pt-[88px]">
        <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-7 lg:py-6">
          {/* Workspace Context Bar */}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                {headerTitle}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">{orgLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{store.activeFy}</span>
                <span aria-hidden="true">·</span>
                <span>{FY_DESCRIPTORS[store.activeFy] ?? 'Fiscal Year'}</span>
                <span aria-hidden="true">·</span>
                <span>INR (₹)</span>
              </div>
            </div>

            {((activeSection === 'overview' && store.activeScope !== 'group') ||
              activeSection === 'ledger') && (
              <div className="no-print flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSettings({ ...store.settings, tSalaryMode: 'auto' })
                    }
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      store.settings.tSalaryMode === 'auto'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Auto T.Salary
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSettings({ ...store.settings, tSalaryMode: 'manual' })
                    }
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      store.settings.tSalaryMode === 'manual'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Manual T.Salary
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Active Workspace Content */}
          {activeSection === 'overview' && (
            <RemindersDashboardBanner
              rules={store.reminders ?? DEFAULT_REMINDER_RULES}
              vehicles={store.vehicles ?? []}
              onToggleDone={handleToggleReminderDone}
              onNavigate={setActiveSection}
              onOpenSettings={() => setRemindersOpen(true)}
            />
          )}

          {activeSection === 'overview' && store.activeScope === 'group' && (
            <GroupOverviewPanel
              fy={store.activeFy}
              jayam={store.branches.jayam}
              svj={store.branches.svj}
              settings={store.settings}
              onSelectBranch={(bId) =>
                setStore((prev) => ({ ...prev, activeScope: bId }))
              }
              onSelectSection={setActiveSection}
            />
          )}

          {activeSection === 'overview' && store.activeScope !== 'group' && (
            <div className="space-y-6">
              <KpiStrip
                rows={computedRows}
                grandTotal={grandTotal}
                settings={store.settings}
              />

              <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-12">
                <div className="xl:col-span-8">
                  <TurnoverVsSalaryChart
                    rows={computedRows}
                    settings={store.settings}
                    selectedMonthId={selectedMonthId}
                    onSelectMonth={handleOpenDrawerForRow}
                  />
                </div>
                <div className="xl:col-span-4">
                  <DepartmentSplitPanel
                    rows={computedRows}
                    grandTotal={grandTotal}
                    settings={store.settings}
                  />
                </div>
              </div>

              {/* Linked Operational Expense Summaries */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setActiveSection('accommodation')}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Staff Accommodation</span>
                    </div>
                    <div className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatINR(accommodationSummary.totalRent, false)}
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400"> / mo</span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Adv {formatINR(accommodationSummary.totalAdvance, false)} · {accommodationSummary.totalRooms} rooms
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700 dark:group-hover:text-blue-400" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('eb')}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>EB Consumption</span>
                    </div>
                    <div className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatINR(ebSummaryTotals.totalEb, false)}
                      <span className="ml-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
                        ({formatPct(ebSummaryTotals.ebPct, 2)})
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {scopedEbConsumers.length} service meters · Cap {store.settings.ebTargetPct}%
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700 dark:group-hover:text-blue-400" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('canteen')}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Canteen Credits</span>
                    </div>
                    <div className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatINR(canteenTotal, false)}
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {scopedCanteenEntries.length} credit voucher(s) · {formatPct(calcSafePct(canteenTotal, grandTotal.turnover), 2)}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700 dark:group-hover:text-blue-400" aria-hidden="true" />
                </button>
              </div>

              <MonthlyLedgerTable
                orgLabel={orgLabel}
                fy={store.activeFy}
                rows={computedRows}
                grandTotal={grandTotal}
                settings={store.settings}
                onUpdateField={handleUpdateField}
                onOpenMonthDrawer={handleOpenDrawerForRow}
                onExportCsv={handleQuickExportCsv}
                onReplaceRows={handleReplaceFyRows}
                onNotify={notify}
              />
            </div>
          )}

          {activeSection === 'ledger' && (
            <div className="space-y-4">
              {store.activeScope === 'group' && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                  Viewing consolidated Group totals (Jayam Branch 1 + SVJ Branch 2). Select Jayam or SVJ in the sidebar to edit individual cells.
                </div>
              )}
              <MonthlyLedgerTable
                orgLabel={orgLabel}
                fy={store.activeFy}
                rows={computedRows}
                grandTotal={grandTotal}
                settings={store.settings}
                onUpdateField={handleUpdateField}
                onOpenMonthDrawer={handleOpenDrawerForRow}
                onExportCsv={handleQuickExportCsv}
                onReplaceRows={handleReplaceFyRows}
                onNotify={notify}
              />
            </div>
          )}

          {activeSection === 'departments' && (
            <div className="space-y-6">
              <KpiStrip
                rows={computedRows}
                grandTotal={grandTotal}
                settings={store.settings}
              />
              <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <DepartmentSplitPanel
                    rows={computedRows}
                    grandTotal={grandTotal}
                    settings={store.settings}
                  />
                </div>
                <div className="lg:col-span-7">
                  <TurnoverVsSalaryChart
                    rows={computedRows}
                    settings={store.settings}
                    selectedMonthId={selectedMonthId}
                    onSelectMonth={handleOpenDrawerForRow}
                  />
                </div>
              </div>
            </div>
          )}

          {activeSection === 'accommodation' && (
            <AccommodationPanel
              orgLabel={orgLabel}
              items={scopedAccommodations}
              grandTotal={grandTotal}
              activeMonthsCount={activeTurnoverMonthsCount}
              onAdd={handleAddAccommodation}
              onUpdate={handleUpdateAccommodation}
              onDelete={handleDeleteAccommodation}
              onNotify={notify}
            />
          )}

          {activeSection === 'eb' && (
            <EbConsumptionPanel
              orgLabel={orgLabel}
              fy={store.activeFy}
              rows={computedRows}
              consumers={scopedEbConsumers}
              billsForFy={scopedEbBills}
              settings={store.settings}
              onUpdateBill={handleUpdateEbBill}
              onAddConsumer={handleAddEbConsumer}
              onDeleteConsumer={handleDeleteEbConsumer}
              onBulkImportEb={handleBulkImportEb}
              onNotify={notify}
            />
          )}

          {activeSection === 'canteen' && (
            <CanteenExpensesPanel
              orgScope={store.activeScope}
              orgLabel={orgLabel}
              fy={store.activeFy}
              rows={computedRows}
              entries={scopedCanteenEntries}
              openingBalances={scopedOpeningBalances}
              settings={store.settings}
              adminContacts={store.adminContacts ?? []}
              customOrganizations={store.customOrganizations ?? []}
              customUseCasesByCategory={store.customUseCasesByCategory ?? {}}
              onAddOrganization={handleAddCustomOrganization}
              onAddUseCase={handleAddCustomUseCase}
              onAddSupplierContact={handleQuickAddSupplierFromExpenses}
              onAddEntry={handleAddCanteenEntry}
              onAddManyEntries={handleAddManyCanteenEntries}
              onUpdateEntry={handleUpdateCanteenEntry}
              onDeleteEntry={handleDeleteCanteenEntry}
              onBulkImportEntries={handleBulkImportCanteen}
              onNotify={notify}
            />
          )}

          {activeSection === 'vehicles' && (
            <VehicleTrackerPanel
              activeScope={store.activeScope}
              orgLabel={orgLabel}
              vehicles={store.vehicles ?? []}
              customOrganizations={store.customOrganizations ?? []}
              onAddVehicle={handleAddVehicle}
              onUpdateVehicle={handleUpdateVehicle}
              onDeleteVehicle={handleDeleteVehicle}
              onBulkImportVehicles={handleBulkImportVehicles}
              onAddOrganization={handleAddCustomOrganization}
              onNotify={notify}
            />
          )}

          {activeSection === 'admin' && (
            <AdminDirectoryPanel
              activeScope={store.activeScope}
              orgLabel={orgLabel}
              contacts={store.adminContacts ?? []}
              canteenEntries={scopedCanteenEntries}
              customCategories={store.customCategories ?? []}
              customUseCasesByCategory={store.customUseCasesByCategory ?? {}}
              customOrganizations={store.customOrganizations ?? []}
              onAdd={handleAddAdminContact}
              onUpdate={handleUpdateAdminContact}
              onDelete={handleDeleteAdminContact}
              onBulkImport={handleBulkImportAdminContacts}
              onAddCategory={handleAddCustomCategory}
              onAddUseCase={handleAddCustomUseCase}
              onAddOrganization={handleAddCustomOrganization}
              onJumpToExpenses={() => setActiveSection('canteen')}
              onNotify={notify}
            />
          )}

          {activeSection === 'notes' && (
            <NotepadPanel
              notes={store.notes ?? []}
              onAddNote={handleAddNote}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
              onNotify={notify}
            />
          )}

          {activeSection === 'data' && (
            <DataManagementPanel
              orgLabel={COMPANY_META[targetBranchId].name + ' (' + COMPANY_META[targetBranchId].branchLabel + ')'}
              fy={store.activeFy}
              fullStore={store}
              rows={computedRows}
              grandTotal={grandTotal}
              settings={store.settings}
              onUpdateSettings={handleUpdateSettings}
              onReplaceFyRows={handleReplaceFyRows}
              onImportFullBackup={(importedStore) => {
                const defaults = createDefaultStore();
                const hydrated: OrganizationStore = {
                  ...defaults,
                  ...importedStore,
                  branches: {
                    jayam: { ...defaults.branches.jayam, ...(importedStore.branches?.jayam ?? {}) },
                    svj: { ...defaults.branches.svj, ...(importedStore.branches?.svj ?? {}) },
                  },
                  settings: { ...defaults.settings, ...(importedStore.settings ?? {}) },
                  vehicles: Array.isArray(importedStore.vehicles) ? importedStore.vehicles : [],
                  adminContacts: Array.isArray(importedStore.adminContacts) ? importedStore.adminContacts : [],
                  notes: Array.isArray(importedStore.notes) ? importedStore.notes : [],
                  reminders:
                    Array.isArray(importedStore.reminders) && importedStore.reminders.length > 0
                      ? importedStore.reminders
                      : DEFAULT_REMINDER_RULES,
                  customCategories: Array.isArray(importedStore.customCategories)
                    ? importedStore.customCategories
                    : [],
                  customUseCasesByCategory:
                    importedStore.customUseCasesByCategory &&
                    typeof importedStore.customUseCasesByCategory === 'object'
                      ? importedStore.customUseCasesByCategory
                      : {},
                  customOrganizations: Array.isArray(importedStore.customOrganizations)
                    ? importedStore.customOrganizations
                    : [],
                };
                skipNextRemoteSaveRef.current = false;
                setStore(hydrated);
                void saveStoreToMongo(hydrated).then((res) => {
                  if (res.ok) {
                    mongoLoadFailedRef.current = false;
                    setMongoReady(true);
                    notify(
                      `Backup restored & synced to MongoDB (${hydrated.vehicles?.length ?? 0} vehicle(s)).`
                    );
                  } else {
                    notify(
                      res.error
                        ? `Restored locally — ${res.error}`
                        : 'Restored locally (MongoDB unreachable).'
                    );
                  }
                });
              }}
              onResetBlank={() => {
                handleReplaceFyRows(createBlankFyRows(store.activeFy, `${targetBranchId}-`));
                notify(`Cleared ${COMPANY_META[targetBranchId].shortName} ${store.activeFy} entries to zero.`);
              }}
              onLoadSample={() => {
                handleReplaceFyRows(createInitialFy2627Rows(), 'auto');
                notify(`Loaded 9-month sample dataset into ${COMPANY_META[targetBranchId].shortName} ${store.activeFy}.`);
              }}
              onLoadSheetTemplate={() => {
                handleReplaceFyRows(createSheetTemplateFy2627Rows(), 'manual');
                notify(`Loaded Apr–May sheet template into ${COMPANY_META[targetBranchId].shortName} (Manual T.Salary).`);
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <MonthEditorDrawer
        isOpen={drawerOpen}
        rows={drawerEntries}
        initialMonthId={selectedMonthId}
        tSalaryMode={store.settings.tSalaryMode}
        onClose={() => setDrawerOpen(false)}
        onSaveMonth={handleSaveMonth}
      />

      <QuickNotepadDrawer
        isOpen={notepadOpen}
        onClose={() => setNotepadOpen(false)}
        notes={store.notes ?? []}
        onAddNote={handleAddNote}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onNotify={notify}
      />

      <RemindersAutomationDrawer
        isOpen={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        rules={store.reminders ?? DEFAULT_REMINDER_RULES}
        vehicles={store.vehicles ?? []}
        onSaveRules={handleSaveReminders}
        onToggleDone={handleToggleReminderDone}
        onNavigate={setActiveSection}
        onNotify={notify}
      />

      <OfflineIndicator />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 max-w-sm rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:bg-slate-800"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
