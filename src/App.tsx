import {
  AlertCircle,
  BellRing,
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  CreditCard,
  Dumbbell,
  HardDrive,
  History,
  Home,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PauseCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AdminPanelView } from './components/AdminPanelView';
import { AlertsView } from './components/AlertsView';
import { DataProtectionModal } from './components/DataProtectionModal';
import { ExecutiveCashflowChart } from './components/ExecutiveCashflowChart';
import { HistoryView } from './components/HistoryView';
import { LoginScreen } from './components/LoginScreen';
import { ObligationModal } from './components/ObligationModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentModal } from './components/PaymentModal';
import { PaymentPlanView } from './components/PaymentPlanView';
import { PropertiesView } from './components/PropertiesView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RenewContractModal } from './components/RenewContractModal';
import { VehiclesView } from './components/VehiclesView';
import {
  changeOwnPassword,
  createAdminUserApi,
  createObligationApi,
  createPropertyApi,
  createPropertyExpenseApi,
  createVehicleApi,
  createVehicleExpenseApi,
  deleteAdminUserApi,
  deleteObligationApi,
  deletePaymentApi,
  deletePropertyApi,
  deletePropertyExpenseApi,
  deleteVehicleApi,
  deleteVehicleExpenseApi,
  fetchAuthStatus,
  isAuthMutationInProgress,
  payObligationApi,
  payPropertyExpenseInstallmentApi,
  payVehicleExpenseInstallmentApi,
  renewObligationContractApi,
  restoreSessionFromFirebaseUser,
  restoreWorkspaceApi,
  saveUserPlanSettings,
  seedSamplesApi,
  signOutSession,
  subscribeAdminUsersLive,
  subscribeWorkspaceLive,
  togglePropertyExpensePaidApi,
  toggleVehicleExpensePaidApi,
  updateAdminCredentialsApi,
  updateAdminUserApi,
  updateAppConfigApi,
  updateObligationApi,
  updatePropertyApi,
  updatePropertyExpenseApi,
  updateVehicleApi,
  updateVehicleExpenseApi,
  type AuthSessionResponse,
  type ObligationDraftInput,
  type PropertyDraftInput,
  type PropertyExpenseDraftInput,
  type RenewContractInput,
  type VehicleDraftInput,
  type VehicleExpenseDraftInput,
  type WorkspaceResponse,
  type WorkspaceRestorePayload,
} from './lib/apiClient';
import { auth } from './lib/firebase';
import { exportBackupJsonFile } from './lib/persistentMirror';
import {
  computePaymentPlan,
  computePropertyOverviewSummary,
  computeVehicleOverviewSummary,
  daysUntilDate,
  formatCurrency,
  formatShortDate,
  getObligationUrgency,
  getRecurringContractTotal,
  getTodayISO,
} from './lib/financeUtils';
import {
  CATEGORY_META,
  CONTRACT_PERIOD_META,
  DEFAULT_APP_CONFIG,
  KIND_META,
  type AppConfig,
  type AuthUser,
  type CurrencyCode,
  type EnvironmentTheme,
  type Obligation,
  type ObligationCategory,
  type PaymentRecord,
  type PayoffStrategy,
  type Property,
  type PropertyExpense,
  type UserPlanSettings,
  type UserRole,
  type Vehicle,
  type VehicleExpense,
} from './types/finance';

type NavTab = 'overview' | 'alerts' | 'plan' | 'vehicles' | 'properties' | 'history' | 'admin';

const BASE_NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Painel Geral', icon: LayoutDashboard },
  { id: 'alerts', label: 'Alertas de Vencimento', icon: BellRing },
  { id: 'plan', label: 'Plano de Pagamentos', icon: CalendarClock },
  { id: 'vehicles', label: 'Veículos', icon: Car },
  { id: 'properties', label: 'Imóveis', icon: Home },
  { id: 'history', label: 'Histórico', icon: History },
];

function CategoryIcon({ category }: { category: ObligationCategory }) {
  switch (category) {
    case 'cards':
      return <CreditCard className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />;
    case 'gym':
      return <Dumbbell className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />;
    case 'telecom':
      return <Smartphone className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />;
    case 'financing':
      return <Layers className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />;
    default:
      return <CalendarClock className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />;
  }
}

export default function App() {
  // Session lives strictly in React memory so every app startup displays LoginScreen first
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [themeOverride, setThemeOverride] = useState<EnvironmentTheme | null>(null);
  const [settings, setSettings] = useState<UserPlanSettings | null>(null);
  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleExpenses, setVehicleExpenses] = useState<VehicleExpense[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [propertyExpenses, setPropertyExpenses] = useState<PropertyExpense[]>([]);
  const [adminUsers, setAdminUsers] = useState<AuthUser[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ObligationCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'paid_off' | 'all'>('active');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [obligationModalOpen, setObligationModalOpen] = useState(false);
  const [editingObligation, setEditingObligation] = useState<Obligation | null>(null);
  const [payingObligation, setPayingObligation] = useState<Obligation | null>(null);
  const [renewingObligation, setRenewingObligation] = useState<Obligation | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Self password modal
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [ownCurrentPw, setOwnCurrentPw] = useState('');
  const [ownNewPw, setOwnNewPw] = useState('');
  const [ownPwError, setOwnPwError] = useState<string | null>(null);
  const [ownPwSaving, setOwnPwSaving] = useState(false);

  // Backup modal & live sync error boundary state
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [liveSyncError, setLiveSyncError] = useState<Error | null>(null);

  if (liveSyncError) {
    throw liveSyncError;
  }

  const activeEnvironment: EnvironmentTheme = themeOverride ?? appConfig.environmentTheme;

  useEffect(() => {
    const isExecutive = activeEnvironment === 'executive';
    document.documentElement.classList.toggle('dark', isExecutive);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isExecutive ? '#0b101b' : '#f8fafc');
    }
  }, [activeEnvironment]);

  useEffect(() => {
    document.title = `${appConfig.appName} — Gestão de Prestações, Cartões e Plano de Pagamentos`;
  }, [appConfig.appName]);

  const refreshAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const status = await fetchAuthStatus();
      setNeedsAdminSetup(Boolean(status.needsAdminSetup));
      setAppConfig((prev) => ({
        ...prev,
        appName: status.appName || prev.appName,
        appSubtitle: status.appSubtitle ?? prev.appSubtitle,
        environmentTheme: status.environmentTheme ?? prev.environmentTheme,
      }));
    } catch (error) {
      setStatusError(
        error instanceof Error
          ? error.message
          : 'Não foi possível contactar a base de dados na nuvem.',
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const clearSessionState = useCallback(() => {
    setToken(null);
    setCurrentUser(null);
    setSettings(null);
    setObligations([]);
    setPayments([]);
    setVehicles([]);
    setVehicleExpenses([]);
    setProperties([]);
    setPropertyExpenses([]);
    setAdminUsers([]);
    setActiveTab('overview');
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutSession().catch(() => undefined);
    clearSessionState();
    void refreshAuthStatus();
  }, [clearSessionState, refreshAuthStatus]);

  // Listen to Firebase Auth state so devices automatically resume and stay synced
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (isAuthMutationInProgress()) {
        return;
      }
      if (!fbUser) {
        clearSessionState();
        await refreshAuthStatus();
        return;
      }
      setStatusLoading(true);
      setStatusError(null);
      try {
        const session = await restoreSessionFromFirebaseUser(fbUser);
        if (!active) return;
        if (!session) {
          await signOutSession().catch(() => undefined);
          clearSessionState();
          await refreshAuthStatus();
          return;
        }
        setNeedsAdminSetup(false);
        setToken(session.token);
        setCurrentUser(session.user);
        setAppConfig(session.appConfig);
        setSettings(session.settings);
        setStatusLoading(false);
      } catch (error) {
        if (!active) return;
        setStatusError(
          error instanceof Error
            ? error.message
            : 'Não foi possível validar a sessão na base de dados.',
        );
        setStatusLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [clearSessionState, refreshAuthStatus]);

  const applyWorkspaceState = (data: WorkspaceResponse) => {
    setCurrentUser(data.user);
    setAppConfig(data.appConfig);
    setSettings(data.settings);
    setObligations(data.obligations);
    setPayments(data.payments);
    setVehicles(data.vehicles ?? []);
    setVehicleExpenses(data.vehicleExpenses ?? []);
    setProperties(data.properties ?? []);
    setPropertyExpenses(data.propertyExpenses ?? []);
  };

  // Real-time Firestore synchronization across all signed-in devices
  useEffect(() => {
    if (!token) return;
    setDataLoading(true);
    const unsubscribe = subscribeWorkspaceLive(token, {
      onAppConfig: (cfg) => setAppConfig(cfg),
      onAccount: (user, nextSettings) => {
        setCurrentUser(user);
        setSettings(nextSettings);
      },
      onObligations: (items) => setObligations(items),
      onPayments: (items) => setPayments(items),
      onVehicles: (items) => setVehicles(items),
      onVehicleExpenses: (items) => setVehicleExpenses(items),
      onProperties: (items) => setProperties(items),
      onPropertyExpenses: (items) => setPropertyExpenses(items),
      onAccountRevoked: () => {
        void handleSignOut();
      },
      onInitialSyncDone: () => setDataLoading(false),
      onError: (err) => {
        setDataLoading(false);
        setLiveSyncError(err);
      },
    });
    return unsubscribe;
  }, [token, handleSignOut]);

  // Real-time sync of admin accounts directory for Administrators
  useEffect(() => {
    if (!token || currentUser?.role !== 'admin') {
      setAdminUsers([]);
      return;
    }
    return subscribeAdminUsersLive(
      (users) => setAdminUsers(users),
      (err) => setLiveSyncError(err),
    );
  }, [token, currentUser?.role]);

  const handleAuthenticated = (session: AuthSessionResponse) => {
    setNeedsAdminSetup(false);
    setStatusLoading(false);
    setStatusError(null);
    setToken(session.token);
    setCurrentUser(session.user);
    setAppConfig(session.appConfig);
    setSettings(session.settings);
    setActiveTab('overview');
  };

  const effectiveSettings: UserPlanSettings = settings ?? {
    ownerId: currentUser?.id ?? '',
    monthlyBudget: appConfig.defaultMonthlyBudget,
    payoffStrategy: appConfig.defaultPayoffStrategy,
    defaultAlertDays: appConfig.defaultAlertDays,
    currency: appConfig.defaultCurrency,
  };

  const currency = effectiveSettings.currency;

  const navItems = useMemo(() => {
    if (currentUser?.role === 'admin') {
      return [
        ...BASE_NAV_ITEMS,
        { id: 'admin' as NavTab, label: 'Administração', icon: Shield },
      ];
    }
    return BASE_NAV_ITEMS;
  }, [currentUser?.role]);

  const urgentItems = useMemo(() => {
    return obligations
      .filter((o) => o.status === 'active')
      .map((o) => ({
        ob: o,
        urgency: getObligationUrgency(o, effectiveSettings.defaultAlertDays),
      }))
      .filter(
        (x) =>
          x.urgency.tier === 'overdue' ||
          x.urgency.tier === 'due_today' ||
          x.urgency.tier === 'due_soon',
      );
  }, [obligations, effectiveSettings.defaultAlertDays]);

  const paymentsByObligation = useMemo(() => {
    const map = new Map<string, PaymentRecord[]>();
    for (const p of payments) {
      const list = map.get(p.obligationId) ?? [];
      list.push(p);
      map.set(p.obligationId, list);
    }
    return map;
  }, [payments]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    years.add(String(new Date().getFullYear()));
    for (const ob of obligations) {
      if (ob.startDate && ob.startDate.length >= 4) {
        const contractStartYear = Number(ob.startDate.slice(0, 4));
        if (Number.isFinite(contractStartYear)) {
          years.add(String(contractStartYear));
        }
      }
      if (ob.contractEndDate && ob.contractEndDate.length >= 4) {
        const contractEndYear = Number(ob.contractEndDate.slice(0, 4));
        if (Number.isFinite(contractEndYear)) {
          years.add(String(contractEndYear));
        }
      }
      if (ob.nextDueDate && ob.nextDueDate.length >= 4) {
        const startYear = Number(ob.nextDueDate.slice(0, 4));
        if (Number.isFinite(startYear)) {
          years.add(String(startYear));
          if (
            ob.status === 'active' &&
            ob.kind === 'installment' &&
            ob.totalInstallments > ob.paidInstallments
          ) {
            const startMonth = Number(ob.nextDueDate.slice(5, 7)) || 1;
            const remainingCount = ob.totalInstallments - ob.paidInstallments;
            const endYear = Math.min(
              startYear + 10,
              startYear + Math.floor((startMonth - 1 + remainingCount - 1) / 12),
            );
            for (let y = startYear; y <= endYear; y += 1) {
              years.add(String(y));
            }
          }
        }
      }
    }
    for (const p of payments) {
      if (p.paidDate && p.paidDate.length >= 4) {
        years.add(p.paidDate.slice(0, 4));
      }
    }
    for (const exp of vehicleExpenses) {
      if (exp.date && exp.date.length >= 4) {
        years.add(exp.date.slice(0, 4));
      }
      if (exp.dueDate && exp.dueDate.length >= 4) {
        years.add(exp.dueDate.slice(0, 4));
      }
    }
    for (const exp of propertyExpenses) {
      if (exp.date && exp.date.length >= 4) {
        years.add(exp.date.slice(0, 4));
      }
      if (exp.dueDate && exp.dueDate.length >= 4) {
        years.add(exp.dueDate.slice(0, 4));
      }
    }
    return Array.from(years).sort((a, b) => a.localeCompare(b));
  }, [obligations, payments, vehicleExpenses, propertyExpenses]);

  const obligationMatchesYear = (ob: Obligation, targetYearStr: string): boolean => {
    if (targetYearStr === 'all') return true;
    if (ob.startDate && ob.startDate.startsWith(targetYearStr)) return true;
    if (ob.contractEndDate && ob.contractEndDate.startsWith(targetYearStr)) return true;
    if (ob.nextDueDate.startsWith(targetYearStr)) return true;
    const obPayments = paymentsByObligation.get(ob.id);
    if (obPayments?.some((p) => p.paidDate.startsWith(targetYearStr))) return true;
    if (
      ob.status === 'active' &&
      ob.kind === 'installment' &&
      ob.totalInstallments > ob.paidInstallments
    ) {
      const startYear = Number(ob.nextDueDate.slice(0, 4));
      const startMonth = Number(ob.nextDueDate.slice(5, 7)) || 1;
      const remainingCount = ob.totalInstallments - ob.paidInstallments;
      const endYear = startYear + Math.floor((startMonth - 1 + remainingCount - 1) / 12);
      const targetYear = Number(targetYearStr);
      if (Number.isFinite(targetYear) && targetYear >= startYear && targetYear <= endYear) {
        return true;
      }
    }
    return false;
  };

  const yearScopedObligations = useMemo(
    () => obligations.filter((o) => obligationMatchesYear(o, yearFilter)),
    [obligations, yearFilter, paymentsByObligation],
  );

  const overviewUrgentItems = useMemo(() => {
    return yearScopedObligations
      .filter((o) => o.status === 'active')
      .map((o) => ({
        ob: o,
        urgency: getObligationUrgency(o, effectiveSettings.defaultAlertDays),
      }))
      .filter(
        (x) =>
          x.urgency.tier === 'overdue' ||
          x.urgency.tier === 'due_today' ||
          x.urgency.tier === 'due_soon',
      );
  }, [yearScopedObligations, effectiveSettings.defaultAlertDays]);

  const planSummary = useMemo(
    () =>
      computePaymentPlan(
        yearScopedObligations,
        effectiveSettings.monthlyBudget,
        effectiveSettings.payoffStrategy,
      ),
    [yearScopedObligations, effectiveSettings.monthlyBudget, effectiveSettings.payoffStrategy],
  );

  const yearScopedVehicleExpenses = useMemo(() => {
    if (yearFilter === 'all') return vehicleExpenses;
    return vehicleExpenses.filter((exp) => {
      const matchesDate = exp.date.startsWith(yearFilter);
      const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
      return matchesDate || matchesDue;
    });
  }, [vehicleExpenses, yearFilter]);

  const yearScopedPropertyExpenses = useMemo(() => {
    if (yearFilter === 'all') return propertyExpenses;
    return propertyExpenses.filter((exp) => {
      const matchesDate = exp.date.startsWith(yearFilter);
      const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
      return matchesDate || matchesDue;
    });
  }, [propertyExpenses, yearFilter]);

  const currentMonthPrefix = getTodayISO().slice(0, 7);
  const currentMonthLabel = useMemo(() => {
    const label = new Intl.DateTimeFormat('pt-PT', {
      month: 'short',
      year: 'numeric',
    }).format(new Date());
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, []);

  const vehicleSummary = useMemo(
    () => computeVehicleOverviewSummary(vehicles, yearScopedVehicleExpenses, currentMonthPrefix),
    [vehicles, yearScopedVehicleExpenses, currentMonthPrefix],
  );

  const propertySummary = useMemo(
    () => computePropertyOverviewSummary(properties, yearScopedPropertyExpenses, currentMonthPrefix),
    [properties, yearScopedPropertyExpenses, currentMonthPrefix],
  );

  const obligationsTotalContracted = useMemo(() => {
    let total = 0;
    for (const ob of yearScopedObligations) {
      if (ob.kind === 'recurring') {
        total += getRecurringContractTotal(ob);
      } else {
        total += ob.totalAmount > 0 ? ob.totalAmount : ob.remainingAmount;
      }
    }
    return Math.round(total * 100) / 100;
  }, [yearScopedObligations]);

  const combinedPendingBalance =
    Math.round(
      (planSummary.totalDebtBalance + vehicleSummary.totalPending + propertySummary.totalPending) *
        100,
    ) / 100;
  const combinedMonthlyCommitment =
    Math.round(
      (planSummary.requiredMonthlyMinimum +
        vehicleSummary.monthlyInstallmentCommitment +
        propertySummary.monthlyMortgageCommitment) *
        100,
    ) / 100;
  const combinedTotalSpending =
    Math.round((obligationsTotalContracted + vehicleSummary.totalAll + propertySummary.totalAll) * 100) /
    100;
  const currentMonthCombinedOutflow =
    Math.round(
      (planSummary.requiredMonthlyMinimum +
        vehicleSummary.currentMonthSpent +
        propertySummary.currentMonthSpent) *
        100,
    ) / 100;

  const filteredObligations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearScopedObligations.filter((o) => {
      if (categoryFilter !== 'all' && o.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.title.toLowerCase().includes(q) ||
        o.provider.toLowerCase().includes(q) ||
        o.notes.toLowerCase().includes(q)
      );
    });
  }, [yearScopedObligations, categoryFilter, statusFilter, searchQuery]);

  const categoryMonthlyBreakdown = useMemo(() => {
    const totals: Record<ObligationCategory, number> = {
      cards: 0,
      financing: 0,
      gym: 0,
      telecom: 0,
      other: 0,
    };
    for (const o of obligations) {
      if (o.status === 'active') {
        totals[o.category] += o.installmentAmount;
      }
    }
    const grandTotal = Object.values(totals).reduce((a, b) => a + b, 0);
    return { totals, grandTotal };
  }, [obligations]);

  if (!token || !currentUser) {
    return (
      <LoginScreen
        appName={appConfig.appName}
        appSubtitle={appConfig.appSubtitle}
        needsAdminSetup={needsAdminSetup}
        statusLoading={statusLoading}
        statusError={statusError}
        onRetryStatus={() => void refreshAuthStatus()}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const handleSaveObligation = async (draft: ObligationDraftInput) => {
    if (editingObligation) {
      const res = await updateObligationApi(token, editingObligation.id, draft);
      const nextObligations = obligations
        .map((o) => (o.id === editingObligation.id ? res.obligation : o))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
      setObligations(nextObligations);
    } else {
      const res = await createObligationApi(token, draft);
      const nextObligations = [...obligations, res.obligation].sort((a, b) =>
        a.nextDueDate.localeCompare(b.nextDueDate),
      );
      setObligations(nextObligations);
    }
  };

  const handleCreateObligationDirect = async (draft: ObligationDraftInput) => {
    const res = await createObligationApi(token, draft);
    const nextObligations = [...obligations, res.obligation].sort((a, b) =>
      a.nextDueDate.localeCompare(b.nextDueDate),
    );
    setObligations(nextObligations);
  };

  const handleConfirmPayment = async (options: {
    amount: number;
    paidDate: string;
    note: string;
    advanceDueDate: boolean;
    installmentsCount?: number;
  }) => {
    if (!payingObligation) return;
    const res = await payObligationApi(token, payingObligation.id, options);
    const nextObligations = obligations
      .map((o) => (o.id === res.obligation.id ? res.obligation : o))
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    const nextPayments = [res.payment, ...payments].sort((a, b) =>
      b.paidDate.localeCompare(a.paidDate),
    );
    setObligations(nextObligations);
    setPayments(nextPayments);
  };

  const handleRenewContract = async (id: string, input: RenewContractInput) => {
    const res = await renewObligationContractApi(token, id, input);
    const nextObligations = obligations
      .map((o) => (o.id === res.obligation.id ? res.obligation : o))
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    setObligations(nextObligations);
  };

  const handleDeleteObligation = async (id: string) => {
    await deleteObligationApi(token, id);
    setObligations((prev) => prev.filter((o) => o.id !== id));
    setConfirmDeleteId(null);
  };

  const handleUpdateAlertDays = async (days: number) => {
    const res = await saveUserPlanSettings(token, {
      monthlyBudget: effectiveSettings.monthlyBudget,
      payoffStrategy: effectiveSettings.payoffStrategy,
      defaultAlertDays: days,
      currency: effectiveSettings.currency,
    });
    setSettings(res.settings);
  };

  const handleSavePlanSettings = async (updates: {
    monthlyBudget: number;
    payoffStrategy: PayoffStrategy;
    defaultAlertDays: number;
    currency: CurrencyCode;
  }) => {
    const res = await saveUserPlanSettings(token, updates);
    setSettings(res.settings);
  };

  const handleDeletePayment = async (paymentId: string) => {
    await deletePaymentApi(token, paymentId);
    setPayments((prev) => prev.filter((p) => p.id !== paymentId));
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      const res = await seedSamplesApi(token);
      setObligations((prev) =>
        [...prev, ...res.obligations].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      );
    } finally {
      setSeeding(false);
    }
  };

  // Vehicle Handlers
  const handleCreateVehicle = async (draft: VehicleDraftInput) => {
    const res = await createVehicleApi(token, draft);
    setVehicles((prev) => [...prev, res.vehicle].sort((a, b) => a.name.localeCompare(b.name)));
  };

  const handleUpdateVehicle = async (id: string, draft: VehicleDraftInput) => {
    const res = await updateVehicleApi(token, id, draft);
    setVehicles((prev) =>
      prev.map((v) => (v.id === id ? res.vehicle : v)).sort((a, b) => a.name.localeCompare(b.name)),
    );
  };

  const handleDeleteVehicle = async (id: string) => {
    await deleteVehicleApi(token, id);
    setVehicles((prev) => prev.filter((v) => v.id !== id));
    setVehicleExpenses((prev) => prev.filter((ve) => ve.vehicleId !== id));
  };

  const handleCreateVehicleExpense = async (draft: VehicleExpenseDraftInput) => {
    const res = await createVehicleExpenseApi(token, draft);
    setVehicleExpenses((prev) =>
      [res.expense, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
    );
  };

  const handleCreateVehicleExpensesBatch = async (drafts: VehicleExpenseDraftInput[]) => {
    if (drafts.length === 0) return;
    const created: VehicleExpense[] = [];
    for (const draft of drafts) {
      const res = await createVehicleExpenseApi(token, draft);
      created.push(res.expense);
    }
    setVehicleExpenses((prev) =>
      [...created, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
    );
  };

  const handleUpdateVehicleExpense = async (id: string, draft: VehicleExpenseDraftInput) => {
    const res = await updateVehicleExpenseApi(token, id, draft);
    setVehicleExpenses((prev) =>
      prev.map((ve) => (ve.id === id ? res.expense : ve)).sort((a, b) => b.date.localeCompare(a.date)),
    );
  };

  const handleToggleVehicleExpensePaid = async (id: string, isPaid: boolean) => {
    const res = await toggleVehicleExpensePaidApi(token, id, isPaid);
    setVehicleExpenses((prev) => prev.map((ve) => (ve.id === id ? res.expense : ve)));
  };

  const handlePayVehicleExpenseInstallment = async (
    id: string,
    options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
  ) => {
    const res = await payVehicleExpenseInstallmentApi(token, id, options);
    setVehicleExpenses((prev) => prev.map((ve) => (ve.id === id ? res.expense : ve)));
  };

  const handleDeleteVehicleExpense = async (id: string) => {
    await deleteVehicleExpenseApi(token, id);
    setVehicleExpenses((prev) => prev.filter((ve) => ve.id !== id));
  };

  // Property Handlers
  const handleCreateProperty = async (draft: PropertyDraftInput) => {
    const res = await createPropertyApi(token, draft);
    setProperties((prev) => [...prev, res.property].sort((a, b) => a.name.localeCompare(b.name)));
  };

  const handleUpdateProperty = async (id: string, draft: PropertyDraftInput) => {
    const res = await updatePropertyApi(token, id, draft);
    setProperties((prev) =>
      prev.map((p) => (p.id === id ? res.property : p)).sort((a, b) => a.name.localeCompare(b.name)),
    );
  };

  const handleDeleteProperty = async (id: string) => {
    await deletePropertyApi(token, id);
    setProperties((prev) => prev.filter((p) => p.id !== id));
    setPropertyExpenses((prev) => prev.filter((pe) => pe.propertyId !== id));
  };

  const handleCreatePropertyExpense = async (draft: PropertyExpenseDraftInput) => {
    const res = await createPropertyExpenseApi(token, draft);
    setPropertyExpenses((prev) =>
      [res.expense, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
    );
  };

  const handleCreatePropertyExpensesBatch = async (drafts: PropertyExpenseDraftInput[]) => {
    if (drafts.length === 0) return;
    const created: PropertyExpense[] = [];
    for (const draft of drafts) {
      const res = await createPropertyExpenseApi(token, draft);
      created.push(res.expense);
    }
    setPropertyExpenses((prev) =>
      [...created, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
    );
  };

  const handleUpdatePropertyExpense = async (id: string, draft: PropertyExpenseDraftInput) => {
    const res = await updatePropertyExpenseApi(token, id, draft);
    setPropertyExpenses((prev) =>
      prev.map((pe) => (pe.id === id ? res.expense : pe)).sort((a, b) => b.date.localeCompare(a.date)),
    );
  };

  const handleTogglePropertyExpensePaid = async (id: string, isPaid: boolean) => {
    const res = await togglePropertyExpensePaidApi(token, id, isPaid);
    setPropertyExpenses((prev) => prev.map((pe) => (pe.id === id ? res.expense : pe)));
  };

  const handlePayPropertyExpenseInstallment = async (
    id: string,
    options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
  ) => {
    const res = await payPropertyExpenseInstallmentApi(token, id, options);
    setPropertyExpenses((prev) => prev.map((pe) => (pe.id === id ? res.expense : pe)));
  };

  const handleDeletePropertyExpense = async (id: string) => {
    await deletePropertyExpenseApi(token, id);
    setPropertyExpenses((prev) => prev.filter((pe) => pe.id !== id));
  };

  // Backup Handlers
  const handleExportBackup = () => {
    exportBackupJsonFile(currentUser.username, {
      settings: effectiveSettings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
      properties,
      propertyExpenses,
    });
  };

  const handleImportBackup = async (payload: WorkspaceRestorePayload) => {
    const res = await restoreWorkspaceApi(token, payload);
    applyWorkspaceState(res.workspace);
    return res.restored;
  };

  // Admin Handlers
  const handleSaveAppConfig = async (cfg: AppConfig) => {
    const res = await updateAppConfigApi(token, cfg);
    setAppConfig(res.appConfig);
    setThemeOverride(null);
  };

  const handleCreateAdminUser = async (input: {
    username: string;
    displayName: string;
    password: string;
    role: UserRole;
    isActive: boolean;
  }) => {
    const res = await createAdminUserApi(token, input);
    setAdminUsers((prev) => [...prev, res.user]);
  };

  const handleUpdateAdminUser = async (
    userId: string,
    payload: {
      displayName?: string;
      role?: UserRole;
      isActive?: boolean;
    },
  ) => {
    const res = await updateAdminUserApi(token, userId, payload);
    setAdminUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
  };

  const handleDeleteAdminUser = async (userId: string) => {
    await deleteAdminUserApi(token, userId);
    setAdminUsers((prev) => prev.filter((u) => u.id !== userId));
  };

  const handleUpdateAdminCredentials = async (payload: {
    currentPassword: string;
    newPassword?: string;
    displayName?: string;
  }) => {
    const res = await updateAdminCredentialsApi(token, payload);
    setToken(res.token);
    setCurrentUser(res.user);
    setAdminUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    setOwnPwError(null);
    if (ownNewPw.length < 6) {
      setOwnPwError('A nova palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    setOwnPwSaving(true);
    try {
      const res = await changeOwnPassword(token, {
        currentPassword: ownCurrentPw,
        newPassword: ownNewPw,
      });
      setToken(res.token);
      setCurrentUser(res.user);
      setOwnCurrentPw('');
      setOwnNewPw('');
      setPasswordModalOpen(false);
    } catch (error) {
      setOwnPwError(error instanceof Error ? error.message : 'Erro ao alterar palavra-passe.');
    } finally {
      setOwnPwSaving(false);
    }
  };

  const currentTabLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Painel Geral';
  const userInitial = (currentUser.displayName || currentUser.username).charAt(0).toUpperCase();
  const visibleCategories = appConfig.enabledCategories;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b101b] flex transition-colors">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 dark:bg-black/70 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <svg
              viewBox="0 0 28 28"
              className="w-7 h-7 text-teal-700 dark:text-teal-500 shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="24" height="24" rx="6" fill="currentColor" />
              <path
                d="M8.5 14.5L12 18L19.5 10"
                stroke="#ffffff"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
              {appConfig.appName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md lg:hidden cursor-pointer"
            aria-label="Fechar menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-teal-600/15 dark:text-teal-300 dark:border dark:border-teal-500/30'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && urgentItems.length > 0 && (
                  <span
                    className={`font-mono tabular-nums text-xs font-semibold ${
                      isActive ? 'text-amber-300' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {urgentItems.length}
                  </span>
                )}
              </button>
            );
          })}

          {obligations.length > 0 && (
            <div className="pt-6 px-3">
              <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mb-2.5">
                Peso Mensal por Categoria
              </p>
              <div className="space-y-2.5">
                {visibleCategories.map((cat) => {
                  const val = categoryMonthlyBreakdown.totals[cat];
                  const pct =
                    categoryMonthlyBreakdown.grandTotal > 0
                      ? Math.round((val / categoryMonthlyBreakdown.grandTotal) * 100)
                      : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {CATEGORY_META[cat].shortLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                          {formatCurrency(val, currency)}
                        </span>
                      </div>
                      <div className="h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-700 dark:bg-teal-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        {/* Backup, Install & Environment Controls inside Sidebar */}
        <div className="px-3 pb-2 space-y-2">
          <button
            type="button"
            onClick={() => {
              setBackupModalOpen(true);
              setMobileNavOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span className="truncate">Cópia de Segurança</span>
          </button>
          <PWAInstallButton variant="sidebar" />
          <div className="p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setThemeOverride('executive')}
              className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeEnvironment === 'executive'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Building2 className="w-3 h-3" />
              Profissional
            </button>
            <button
              type="button"
              onClick={() => setThemeOverride('classic')}
              className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeEnvironment === 'classic'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sun className="w-3 h-3" />
              Clássico
            </button>
          </div>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {userInitial}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {currentUser.displayName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {currentUser.username} ·{' '}
                  {currentUser.role === 'admin' ? 'Admin' : 'Utilizador'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOwnCurrentPw('');
                  setOwnNewPw('');
                  setOwnPwError(null);
                  setPasswordModalOpen(true);
                }}
                title="Alterar palavra-passe"
                aria-label="Alterar palavra-passe"
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="Terminar sessão"
                aria-label="Terminar sessão"
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3-zone contract preserved, zero mode toggles in header) */}
        <header className="h-16 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg lg:hidden cursor-pointer"
              aria-label="Abrir navegação"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline truncate max-w-[180px]">
                {appConfig.appName}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{currentTabLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingObligation(null);
              setObligationModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova Obrigação
          </button>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-7 space-y-6">
          {appConfig.maintenanceNotice && (
            <div className="bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-xl px-5 py-3 flex items-center gap-3 text-sm text-slate-800 dark:text-slate-200">
              <Megaphone className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{appConfig.maintenanceNotice}</span>
            </div>
          )}

          {activeTab === 'admin' && currentUser.role === 'admin' && (
            <AdminPanelView
              currentUser={currentUser}
              appConfig={appConfig}
              users={adminUsers}
              onSaveAppConfig={handleSaveAppConfig}
              onCreateUser={handleCreateAdminUser}
              onUpdateUser={handleUpdateAdminUser}
              onDeleteUser={handleDeleteAdminUser}
              onUpdateAdminCredentials={handleUpdateAdminCredentials}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsView
              obligations={obligations}
              currency={currency}
              defaultAlertDays={effectiveSettings.defaultAlertDays}
              onUpdateAlertDays={handleUpdateAlertDays}
              onPayClick={(ob) => setPayingObligation(ob)}
              onRenewClick={(ob) => setRenewingObligation(ob)}
            />
          )}

          {activeTab === 'plan' && (
            <PaymentPlanView
              obligations={obligations}
              payments={payments}
              settings={effectiveSettings}
              enabledCategories={appConfig.enabledCategories}
              onSaveSettings={handleSavePlanSettings}
              onAddDebt={handleCreateObligationDirect}
              onEditObligation={(ob) => {
                setEditingObligation(ob);
                setObligationModalOpen(true);
              }}
              onPayClick={(ob) => setPayingObligation(ob)}
            />
          )}

          {activeTab === 'vehicles' && (
            <VehiclesView
              vehicles={vehicles}
              expenses={vehicleExpenses}
              currency={currency}
              loading={dataLoading}
              onCreateVehicle={handleCreateVehicle}
              onUpdateVehicle={handleUpdateVehicle}
              onDeleteVehicle={handleDeleteVehicle}
              onCreateExpense={handleCreateVehicleExpense}
              onCreateExpensesBatch={handleCreateVehicleExpensesBatch}
              onUpdateExpense={handleUpdateVehicleExpense}
              onToggleExpensePaid={handleToggleVehicleExpensePaid}
              onPayInstallment={handlePayVehicleExpenseInstallment}
              onDeleteExpense={handleDeleteVehicleExpense}
            />
          )}

          {activeTab === 'properties' && (
            <PropertiesView
              properties={properties}
              expenses={propertyExpenses}
              currency={currency}
              loading={dataLoading}
              onCreateProperty={handleCreateProperty}
              onUpdateProperty={handleUpdateProperty}
              onDeleteProperty={handleDeleteProperty}
              onCreateExpense={handleCreatePropertyExpense}
              onCreateExpensesBatch={handleCreatePropertyExpensesBatch}
              onUpdateExpense={handleUpdatePropertyExpense}
              onToggleExpensePaid={handleTogglePropertyExpensePaid}
              onPayInstallment={handlePayPropertyExpenseInstallment}
              onDeleteExpense={handleDeletePropertyExpense}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              payments={payments}
              currency={currency}
              onDeletePayment={handleDeletePayment}
            />
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              {urgentItems.length > 0 && (
                <div className="bg-white dark:bg-[#111827] border border-amber-300 dark:border-amber-800/70 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <BellRing className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {urgentItems.length === 1
                          ? '1 pagamento requer atenção imediata'
                          : `${urgentItems.length} pagamentos requerem atenção imediata`}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {urgentItems
                          .slice(0, 3)
                          .map((u) => `${u.ob.title} (${u.urgency.label})`)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('alerts')}
                    className="px-3.5 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Gerir Alertas
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Saldo Devedor Total
                  </span>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                    {formatCurrency(combinedPendingBalance, currency)}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                    {vehicleSummary.totalPending > 0 || propertySummary.totalPending > 0
                      ? `Dívidas: ${formatCurrency(planSummary.totalDebtBalance, currency)}${
                          vehicleSummary.totalPending > 0
                            ? ` · Veículos: ${formatCurrency(vehicleSummary.totalPending, currency)}`
                            : ''
                        }${
                          propertySummary.totalPending > 0
                            ? ` · Imóveis: ${formatCurrency(propertySummary.totalPending, currency)}`
                            : ''
                        }`
                      : yearFilter === 'all'
                        ? 'Cartões e financiamentos ativos'
                        : `Cartões e financiamentos · ${yearFilter}`}
                  </span>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Compromisso Mensal
                  </span>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                    {formatCurrency(combinedMonthlyCommitment, currency)}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                    {vehicleSummary.monthlyInstallmentCommitment > 0 ||
                    propertySummary.monthlyMortgageCommitment > 0
                      ? `Compromissos: ${formatCurrency(planSummary.requiredMonthlyMinimum, currency)}${
                          vehicleSummary.monthlyInstallmentCommitment > 0
                            ? ` · Veículos: ${formatCurrency(vehicleSummary.monthlyInstallmentCommitment, currency)}`
                            : ''
                        }${
                          propertySummary.monthlyMortgageCommitment > 0
                            ? ` · Imóveis: ${formatCurrency(propertySummary.monthlyMortgageCommitment, currency)}`
                            : ''
                        }`
                      : `Orçamento: ${formatCurrency(effectiveSettings.monthlyBudget, currency)}/mês`}
                  </span>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Alertas de Vencimento
                  </span>
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
                      overviewUrgentItems.length > 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {overviewUrgentItems.length}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                    {overviewUrgentItems.length > 0
                      ? 'Atrasados ou a vencer em breve'
                      : vehicleSummary.pendingCount + propertySummary.pendingCount > 0
                        ? `${vehicleSummary.pendingCount + propertySummary.pendingCount} pendente(s) em veículos/imóveis`
                        : 'Todos os prazos sob controlo'}
                  </span>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Previsão de Quitação
                  </span>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 capitalize">
                    {planSummary.monthsToDebtFree === 0
                      ? 'Sem dívidas'
                      : planSummary.monthsToDebtFree === null
                        ? '> 10 anos'
                        : `${planSummary.monthsToDebtFree} meses`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('plan')}
                    className="text-[11px] text-teal-700 dark:text-teal-400 hover:underline font-medium mt-1 cursor-pointer"
                  >
                    Abrir Plano de Pagamentos
                  </button>
                </div>
              </div>

              {/* Consolidated General Spending Overview (Obligations + Vehicles + Properties) */}
              <section
                aria-label="Custos de Veículos, Imóveis e Noção Geral de Gastos"
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 dark:tracking-[0.01em]">
                      Custos de Veículos, Imóveis e Noção Geral de Gastos
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Consolidado de compromissos financeiros, despesas automóveis e custos de
                      habitação · {yearFilter === 'all' ? 'Todos os anos' : yearFilter}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('vehicles')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Car className="w-3.5 h-3.5" />
                      Gerir Veículos
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('properties')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Home className="w-3.5 h-3.5" />
                      Gerir Imóveis
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
                  <div className="p-5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Total Geral de Gastos
                    </span>
                    <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {formatCurrency(combinedTotalSpending, currency)}
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                      Compromissos: {formatCurrency(obligationsTotalContracted, currency)} · Veículos:{' '}
                      {formatCurrency(vehicleSummary.totalAll, currency)} · Imóveis:{' '}
                      {formatCurrency(propertySummary.totalAll, currency)}
                    </span>
                  </div>

                  <div className="p-5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Custos dos Veículos
                    </span>
                    <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {formatCurrency(vehicleSummary.totalAll, currency)}
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                      {vehicles.length} {vehicles.length === 1 ? 'veículo' : 'veículos'} · Pago:{' '}
                      {formatCurrency(vehicleSummary.totalPaid, currency)}
                      {vehicleSummary.totalPending > 0
                        ? ` · Falta: ${formatCurrency(vehicleSummary.totalPending, currency)}`
                        : ''}
                    </span>
                  </div>

                  <div className="p-5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Custos dos Imóveis
                    </span>
                    <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {formatCurrency(propertySummary.totalAll, currency)}
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                      {properties.length} {properties.length === 1 ? 'imóvel' : 'imóveis'} · Pago:{' '}
                      {formatCurrency(propertySummary.totalPaid, currency)}
                      {propertySummary.totalPending > 0
                        ? ` · Falta: ${formatCurrency(propertySummary.totalPending, currency)}`
                        : ''}
                    </span>
                  </div>

                  <div className="p-5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Fluxo em {currentMonthLabel}
                    </span>
                    <p className="text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                      {formatCurrency(currentMonthCombinedOutflow, currency)}
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                      Obrigações: {formatCurrency(planSummary.requiredMonthlyMinimum, currency)} ·
                      Veículos: {formatCurrency(vehicleSummary.currentMonthSpent, currency)} · Imóveis:{' '}
                      {formatCurrency(propertySummary.currentMonthSpent, currency)}
                    </span>
                  </div>
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                  {/* Vehicles Column */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Car className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        Veículos por Categoria e Viatura
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('vehicles')}
                        className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        Ver detalhes
                      </button>
                    </div>

                    {vehicles.length === 0 && yearScopedVehicleExpenses.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                        Nenhum veículo ou despesa automóvel registada ainda.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {vehicleSummary.totalAll > 0 && (
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                            {vehicleSummary.fuelAndTolls > 0 && (
                              <div
                                className="h-full bg-teal-600 dark:bg-teal-500"
                                style={{
                                  width: `${Math.round((vehicleSummary.fuelAndTolls / vehicleSummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                            {vehicleSummary.maintenanceAndLegal > 0 && (
                              <div
                                className="h-full bg-amber-500 dark:bg-amber-400"
                                style={{
                                  width: `${Math.round((vehicleSummary.maintenanceAndLegal / vehicleSummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                            {vehicleSummary.installmentsAndOther > 0 && (
                              <div
                                className="h-full bg-slate-500 dark:bg-slate-400"
                                style={{
                                  width: `${Math.round((vehicleSummary.installmentsAndOther / vehicleSummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                          </div>
                        )}

                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 dark:bg-teal-500 inline-block shrink-0" />
                              Combustíveis e Portagens
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(vehicleSummary.fuelAndTolls, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 dark:bg-amber-400 inline-block shrink-0" />
                              IUC, Seguros, Inspeção e Oficinas
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(vehicleSummary.maintenanceAndLegal, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 dark:bg-slate-400 inline-block shrink-0" />
                              Prestações da Compra e Outros
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(vehicleSummary.installmentsAndOther, currency)}
                            </span>
                          </div>
                        </div>

                        {vehicleSummary.perVehicle.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
                            {vehicleSummary.perVehicle.map((row) => (
                              <div
                                key={row.vehicle.id}
                                className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                              >
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {row.vehicle.name}
                                  {row.vehicle.plate ? ` (${row.vehicle.plate})` : ''}
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                                  {formatCurrency(row.total, currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Properties Column */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Home className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        Imóveis por Categoria e Habitação
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('properties')}
                        className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        Ver detalhes
                      </button>
                    </div>

                    {properties.length === 0 && yearScopedPropertyExpenses.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                        Nenhum imóvel ou custo de habitação registado ainda.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {propertySummary.totalAll > 0 && (
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                            {propertySummary.housingCore > 0 && (
                              <div
                                className="h-full bg-teal-600 dark:bg-teal-500"
                                style={{
                                  width: `${Math.round((propertySummary.housingCore / propertySummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                            {propertySummary.utilities > 0 && (
                              <div
                                className="h-full bg-amber-500 dark:bg-amber-400"
                                style={{
                                  width: `${Math.round((propertySummary.utilities / propertySummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                            {propertySummary.telecomAndInternet > 0 && (
                              <div
                                className="h-full bg-sky-500 dark:bg-sky-400"
                                style={{
                                  width: `${Math.round((propertySummary.telecomAndInternet / propertySummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                            {propertySummary.maintenanceAndOther > 0 && (
                              <div
                                className="h-full bg-slate-500 dark:bg-slate-400"
                                style={{
                                  width: `${Math.round((propertySummary.maintenanceAndOther / propertySummary.totalAll) * 100)}%`,
                                }}
                              />
                            )}
                          </div>
                        )}

                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 dark:bg-teal-500 inline-block shrink-0" />
                              Renda, Prestação da Casa e Condomínio
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(propertySummary.housingCore, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 dark:bg-amber-400 inline-block shrink-0" />
                              Água, Luz e Gás
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(propertySummary.utilities, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 dark:bg-sky-400 inline-block shrink-0" />
                              Telecomunicações e Internet
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(propertySummary.telecomAndInternet, currency)}
                            </span>
                          </div>
                          {propertySummary.maintenanceAndOther > 0 && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 dark:bg-slate-400 inline-block shrink-0" />
                                Manutenção e Outros
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatCurrency(propertySummary.maintenanceAndOther, currency)}
                              </span>
                            </div>
                          )}
                        </div>

                        {propertySummary.perProperty.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
                            {propertySummary.perProperty.map((row) => (
                              <div
                                key={row.property.id}
                                className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                              >
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {row.property.name}
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                                  {formatCurrency(row.total, currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {!dataLoading && yearScopedObligations.length > 0 && (
                <ExecutiveCashflowChart
                  obligations={yearScopedObligations}
                  plan={planSummary}
                  currency={currency}
                  yearFilter={yearFilter}
                />
              )}

              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        categoryFilter === 'all'
                          ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Todas
                    </button>
                    {visibleCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          categoryFilter === cat
                            ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {CATEGORY_META[cat].shortLabel}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filtrar por nome ou entidade..."
                        className="pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500 w-56"
                      />
                    </div>

                    <select
                      aria-label="Filtrar por ano"
                      value={yearFilter}
                      onChange={(e) => setYearFilter(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    >
                      <option value="all">Todos os anos</option>
                      {availableYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filtrar por estado"
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(e.target.value as 'active' | 'paid_off' | 'all')
                      }
                      className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    >
                      <option value="active">Em curso</option>
                      <option value="paid_off">Quitados</option>
                      <option value="all">Todos os estados</option>
                    </select>
                  </div>
                </div>
              </div>

              {dataLoading ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                  {[1, 2, 3, 4].map((row) => (
                    <div key={row} className="p-5 flex items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                        <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-1/2" />
                      </div>
                      <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-24" />
                    </div>
                  ))}
                </div>
              ) : obligations.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                  <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center mx-auto mb-4">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Comece a organizar as suas prestações e dívidas
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                    Registe prestações de cartões, financiamentos parcelados, mensalidades de
                    ginásio, telecomunicações e outros serviços para ativar alertas de vencimento e
                    o seu plano de quitação.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingObligation(null);
                        setObligationModalOpen(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      Adicionar Primeiro Registo
                    </button>
                    {appConfig.allowSampleDataButton && (
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={handleSeedSamples}
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                        {seeding ? 'A carregar...' : 'Carregar Exemplos Reais'}
                      </button>
                    )}
                  </div>
                </div>
              ) : filteredObligations.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Nenhum compromisso corresponde aos filtros selecionados.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('all');
                      setStatusFilter('all');
                      setYearFilter('all');
                      setSearchQuery('');
                    }}
                    className="mt-3 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    Limpar filtros
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-5">Compromisso</th>
                          <th className="py-3 px-4">Vencimento e Estado</th>
                          <th className="py-3 px-4">Progresso / Saldo</th>
                          <th className="py-3 px-4 text-right">Prestação Mensal</th>
                          <th className="py-3 px-5 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                        {filteredObligations.map((ob) => {
                          const urgency = getObligationUrgency(
                            ob,
                            effectiveSettings.defaultAlertDays,
                          );
                          const isPaidOff = ob.status === 'paid_off';
                          const progressPct =
                            ob.kind === 'installment' && ob.totalInstallments > 0
                              ? Math.min(
                                  100,
                                  Math.round((ob.paidInstallments / ob.totalInstallments) * 100),
                                )
                              : ob.kind === 'card_debt' && ob.totalAmount > 0
                                ? Math.min(
                                    100,
                                    Math.max(
                                      0,
                                      Math.round(
                                        ((ob.totalAmount - ob.remainingAmount) / ob.totalAmount) *
                                          100,
                                      ),
                                    ),
                                  )
                                : null;

                          const statusColor =
                            urgency.tier === 'overdue'
                              ? 'text-red-700 dark:text-red-400'
                              : urgency.tier === 'due_today' || urgency.tier === 'due_soon'
                                ? 'text-amber-700 dark:text-amber-400'
                                : urgency.tier === 'paused'
                                  ? 'text-slate-500 dark:text-slate-400'
                                  : urgency.tier === 'paid_off'
                                    ? 'text-slate-600 dark:text-slate-400'
                                    : 'text-emerald-700 dark:text-emerald-400';

                          return (
                            <tr
                              key={ob.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition-colors"
                            >
                              <td className="py-3.5 px-5">
                                <div className="flex items-start gap-3">
                                  <div className="mt-0.5">
                                    <CategoryIcon category={ob.category} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                                      {ob.title}
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                                      <span>{CATEGORY_META[ob.category].shortLabel}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{KIND_META[ob.kind].label}</span>
                                      {ob.provider && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span>{ob.provider}</span>
                                        </>
                                      )}
                                      {ob.startDate && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            Início: {formatShortDate(ob.startDate)}
                                          </span>
                                        </>
                                      )}
                                      {ob.kind === 'recurring' && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span>
                                            Contrato{' '}
                                            {
                                              CONTRACT_PERIOD_META[ob.contractPeriod ?? 'monthly']
                                                .shortLabel
                                            }
                                          </span>
                                          {ob.contractEndDate && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span className="font-mono tabular-nums">
                                                Até {formatShortDate(ob.contractEndDate)}
                                              </span>
                                            </>
                                          )}
                                        </>
                                      )}
                                      {ob.kind === 'installment' && (ob.downPayment ?? 0) > 0 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            Entrada: {formatCurrency(ob.downPayment, currency)}
                                          </span>
                                        </>
                                      )}
                                      {ob.interestRateMonthly > 0 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            {ob.interestRateMonthly}%/mês
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <div className="text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                  {formatShortDate(ob.nextDueDate)}
                                </div>
                                <div
                                  className={`inline-flex items-center gap-1 text-xs font-medium mt-0.5 ${statusColor}`}
                                >
                                  {urgency.tier === 'overdue' && (
                                    <AlertCircle className="w-3.5 h-3.5" />
                                  )}
                                  {(urgency.tier === 'due_today' ||
                                    urgency.tier === 'due_soon') && (
                                    <BellRing className="w-3.5 h-3.5" />
                                  )}
                                  {urgency.tier === 'paused' && (
                                    <PauseCircle className="w-3.5 h-3.5" />
                                  )}
                                  {(urgency.tier === 'on_track' ||
                                    urgency.tier === 'paid_off') && (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>{urgency.label}</span>
                                </div>
                              </td>

                              <td className="py-3.5 px-4">
                                {ob.kind === 'recurring' ? (
                                  (() => {
                                    const endDays = ob.contractEndDate
                                      ? daysUntilDate(ob.contractEndDate)
                                      : null;
                                    const nearEnd = endDays !== null && endDays <= 15;
                                    return (
                                      <div className="text-xs space-y-0.5">
                                        <div className="text-slate-700 dark:text-slate-200 font-medium">
                                          {CONTRACT_PERIOD_META[ob.contractPeriod ?? 'monthly'].shortLabel}
                                          {' · '}
                                          <span className="font-mono tabular-nums">
                                            {ob.paidInstallments} meses pagos
                                          </span>
                                        </div>
                                        <div className="text-[11px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                                          Total contrato: {formatCurrency(getRecurringContractTotal(ob), currency)}
                                        </div>
                                        {ob.contractEndDate ? (
                                          <div
                                            className={`text-[11px] font-mono tabular-nums ${
                                              nearEnd
                                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                                : 'text-slate-500 dark:text-slate-400'
                                            }`}
                                          >
                                            {ob.autoRenew ? 'Renova auto.' : 'Termina'} em{' '}
                                            {formatShortDate(ob.contractEndDate)}
                                          </div>
                                        ) : (
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                            {ob.autoRenew ? 'Renovação automática' : 'Renovação manual'}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <div className="w-40 space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                                        {formatCurrency(ob.remainingAmount, currency)}
                                      </span>
                                      {ob.kind === 'installment' && ob.totalInstallments > 0 && (
                                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                          {ob.paidInstallments}/{ob.totalInstallments}
                                        </span>
                                      )}
                                    </div>
                                    {progressPct !== null && (
                                      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                        <div
                                          className="h-full bg-teal-700 dark:bg-teal-500 rounded-full"
                                          style={{ width: `${progressPct}%` }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>

                              <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatCurrency(ob.installmentAmount, currency)}
                              </td>

                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                {confirmDeleteId === ob.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteObligation(ob.id)}
                                      className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    {!isPaidOff && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => setPayingObligation(ob)}
                                          className="px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                          Pagar
                                        </button>
                                        {ob.kind === 'recurring' && (
                                          <button
                                            type="button"
                                            onClick={() => setRenewingObligation(ob)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                                            title="Renovar ou alterar duração do contrato"
                                          >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            Renovar
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingObligation(ob);
                                            setObligationModalOpen(true);
                                          }}
                                          className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                                          aria-label={`Editar ${ob.title}`}
                                        >
                                          <Pencil className="w-4 h-4" />
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(ob.id)}
                                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors cursor-pointer"
                                      aria-label={`Eliminar ${ob.title}`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <ObligationModal
        isOpen={obligationModalOpen}
        editing={editingObligation}
        defaultAlertDays={effectiveSettings.defaultAlertDays}
        currency={currency}
        enabledCategories={appConfig.enabledCategories}
        onClose={() => {
          setObligationModalOpen(false);
          setEditingObligation(null);
        }}
        onSave={handleSaveObligation}
        onRequestRenew={(ob) => setRenewingObligation(ob)}
      />

      <PaymentModal
        obligation={payingObligation}
        currency={currency}
        onClose={() => setPayingObligation(null)}
        onConfirm={handleConfirmPayment}
      />

      <RenewContractModal
        obligation={renewingObligation}
        currency={currency}
        onClose={() => setRenewingObligation(null)}
        onConfirm={handleRenewContract}
      />

      <DataProtectionModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        recordSummary={{
          obligations: obligations.length,
          payments: payments.length,
          vehicles: vehicles.length,
          vehicleExpenses: vehicleExpenses.length,
          properties: properties.length,
          propertyExpenses: propertyExpenses.length,
        }}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />

      {/* Self Password Change Modal */}
      {passwordModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pw-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 id="pw-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                Alterar Palavra-passe
              </h2>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleChangeOwnPassword} className="p-6 space-y-4">
              {ownPwError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                >
                  {ownPwError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Palavra-passe Atual
                </label>
                <input
                  type="password"
                  required
                  value={ownCurrentPw}
                  onChange={(e) => setOwnCurrentPw(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nova Palavra-passe
                </label>
                <input
                  type="password"
                  required
                  value={ownNewPw}
                  onChange={(e) => setOwnNewPw(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={ownPwSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {ownPwSaving ? 'A guardar...' : 'Alterar Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
