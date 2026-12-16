import {
  AlertCircle,
  BellRing,
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  Cloud,
  CreditCard,
  Dumbbell,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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
import { PWAInstallButton } from './components/PWAInstallButton';
import { VehiclesView } from './components/VehiclesView';
import {
  changeOwnPassword,
  createAdminUserApi,
  createObligationApi,
  createVehicleApi,
  createVehicleExpenseApi,
  deleteAdminUserApi,
  deleteObligationApi,
  deletePaymentApi,
  deleteVehicleApi,
  deleteVehicleExpenseApi,
  fetchAdminUsersApi,
  fetchAuthStatus,
  fetchWorkspace,
  payObligationApi,
  payVehicleExpenseInstallmentApi,
  restoreWorkspaceApi,
  saveUserPlanSettings,
  seedSamplesApi,
  toggleVehicleExpensePaidApi,
  updateAdminCredentialsApi,
  updateAdminUserApi,
  updateAppConfigApi,
  updateObligationApi,
  updateVehicleApi,
  updateVehicleExpenseApi,
  type AuthSessionResponse,
  type ObligationDraftInput,
  type VehicleDraftInput,
  type VehicleExpenseDraftInput,
  type WorkspaceResponse,
  type WorkspaceRestorePayload,
} from './lib/apiClient';
import {
  connectGoogleCloud,
  disconnectGoogleCloud,
  getCurrentCloudUser,
  pullCloudWorkspace,
  pushMissingRecordsToCloud,
  subscribeCloudAuth,
  subscribeCloudWorkspace,
  syncCloudCreatePayment,
  syncCloudDeleteObligation,
  syncCloudDeletePayment,
  syncCloudDeleteVehicle,
  syncCloudDeleteVehicleExpense,
  syncCloudSaveSettings,
  syncCloudUpsertObligation,
  syncCloudUpsertVehicle,
  syncCloudUpsertVehicleExpense,
  syncCloudUpsertVehicleExpensesBatch,
  toCloudUserInfo,
} from './lib/cloudSync';
import {
  countSnapshotItems,
  exportBackupJsonFile,
  loadWorkspaceMirror,
  saveWorkspaceMirror,
} from './lib/persistentMirror';
import {
  computePaymentPlan,
  formatCurrency,
  formatShortDate,
  getObligationUrgency,
} from './lib/financeUtils';
import {
  CATEGORY_META,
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
  type UserPlanSettings,
  type UserRole,
  type Vehicle,
  type VehicleExpense,
} from './types/finance';

type NavTab = 'overview' | 'alerts' | 'plan' | 'vehicles' | 'history' | 'admin';

const BASE_NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Painel Geral', icon: LayoutDashboard },
  { id: 'alerts', label: 'Alertas de Vencimento', icon: BellRing },
  { id: 'plan', label: 'Plano de Pagamentos', icon: CalendarClock },
  { id: 'vehicles', label: 'Veículos', icon: Car },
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
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [themeOverride, setThemeOverride] = useState<EnvironmentTheme | null>(null);
  const [settings, setSettings] = useState<UserPlanSettings | null>(null);
  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleExpenses, setVehicleExpenses] = useState<VehicleExpense[]>([]);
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Self password modal
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [ownCurrentPw, setOwnCurrentPw] = useState('');
  const [ownNewPw, setOwnNewPw] = useState('');
  const [ownPwError, setOwnPwError] = useState<string | null>(null);
  const [ownPwSaving, setOwnPwSaving] = useState(false);

  // Cloud sync & backup protection state
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [cloudUser, setCloudUser] = useState<FirebaseUser | null>(() => getCurrentCloudUser());
  const [cloudAuthReady, setCloudAuthReady] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudPromptDismissed, setCloudPromptDismissed] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const initialCloudSyncedForTokenRef = useRef<string | null>(null);
  const cloudSyncInFlightRef = useRef(false);
  const lastAutoSyncMsRef = useRef(0);
  const latestWorkspaceRef = useRef<WorkspaceResponse | null>(null);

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

  const refreshAuthStatus = async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const status = await fetchAuthStatus();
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
          : 'Não foi possível contactar o servidor de autenticação.',
      );
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    void refreshAuthStatus();
  }, []);

  useEffect(() => {
    return subscribeCloudAuth((fbUser) => {
      setCloudUser(fbUser);
      setCloudAuthReady(true);
    });
  }, []);

  const applyWorkspaceState = (
    data: WorkspaceResponse,
    options?: { allowEmptyOverwrite?: boolean },
  ) => {
    setCurrentUser(data.user);
    setAppConfig(data.appConfig);
    setSettings(data.settings);
    setObligations(data.obligations);
    setPayments(data.payments);
    setVehicles(data.vehicles ?? []);
    setVehicleExpenses(data.vehicleExpenses ?? []);
    saveWorkspaceMirror(
      data.user.username,
      {
        settings: data.settings,
        obligations: data.obligations,
        payments: data.payments,
        vehicles: data.vehicles ?? [],
        vehicleExpenses: data.vehicleExpenses ?? [],
      },
      options,
    );
  };

  const markPendingCloudSync = (pending: boolean) => {
    try {
      if (pending) {
        window.localStorage.setItem('gp_pending_cloud_sync_v1', '1');
      } else {
        window.localStorage.removeItem('gp_pending_cloud_sync_v1');
      }
    } catch {
      // Ignore storage errors
    }
  };

  const hasPendingCloudSync = (): boolean => {
    try {
      return window.localStorage.getItem('gp_pending_cloud_sync_v1') === '1';
    } catch {
      return false;
    }
  };

  const runBidirectionalCloudSync = async (
    activeToken: string,
    fbUser: FirebaseUser,
    currentWorkspace: WorkspaceResponse,
  ): Promise<{ pulled: number; uploaded: number; workspace: WorkspaceResponse }> => {
    if (cloudSyncInFlightRef.current) {
      return { pulled: 0, uploaded: 0, workspace: currentWorkspace };
    }
    cloudSyncInFlightRef.current = true;
    setCloudSyncing(true);
    setCloudSyncError(null);
    try {
      const cloudSnap = await pullCloudWorkspace(fbUser);
      const cloudHasItems = countSnapshotItems(cloudSnap) > 0;
      let mergedWorkspace = currentWorkspace;
      let pulled = 0;

      if (cloudHasItems || cloudSnap.settings) {
        const restoreRes = await restoreWorkspaceApi(activeToken, {
          settings: cloudSnap.settings,
          obligations: cloudSnap.obligations,
          payments: cloudSnap.payments,
          vehicles: cloudSnap.vehicles,
          vehicleExpenses: cloudSnap.vehicleExpenses,
          overwriteSettings: countSnapshotItems(currentWorkspace) === 0 && Boolean(cloudSnap.settings),
          mergeNewer: true,
        });
        mergedWorkspace = restoreRes.workspace;
        pulled =
          restoreRes.restored.obligations +
          restoreRes.restored.payments +
          restoreRes.restored.vehicles +
          restoreRes.restored.vehicleExpenses;
        applyWorkspaceState(mergedWorkspace);
      }

      const { uploaded } = await pushMissingRecordsToCloud(
        fbUser,
        {
          settings: mergedWorkspace.settings,
          obligations: mergedWorkspace.obligations,
          payments: mergedWorkspace.payments,
          vehicles: mergedWorkspace.vehicles ?? [],
          vehicleExpenses: mergedWorkspace.vehicleExpenses ?? [],
        },
        cloudSnap,
      );

      markPendingCloudSync(false);
      lastAutoSyncMsRef.current = Date.now();
      setLastSyncedAt(new Date().toISOString());
      return { pulled, uploaded, workspace: mergedWorkspace };
    } catch (error) {
      markPendingCloudSync(true);
      setCloudSyncError(
        'Não foi possível concluir a sincronização com a nuvem. Os seus dados continuam guardados neste dispositivo e serão sincronizados assim que houver ligação.',
      );
      throw error;
    } finally {
      cloudSyncInFlightRef.current = false;
      setCloudSyncing(false);
    }
  };

  const loadWorkspace = async (activeToken: string) => {
    setDataLoading(true);
    try {
      let data = await fetchWorkspace(activeToken);

      // Layer 1: Zero-data-loss auto-recovery from local mirror if server disk was reset
      if (countSnapshotItems(data) === 0) {
        const mirror = loadWorkspaceMirror(data.user.username);
        if (mirror && countSnapshotItems(mirror) > 0) {
          try {
            const restored = await restoreWorkspaceApi(activeToken, {
              settings: mirror.settings,
              obligations: mirror.obligations,
              payments: mirror.payments,
              vehicles: mirror.vehicles,
              vehicleExpenses: mirror.vehicleExpenses,
            });
            data = restored.workspace;
          } catch (err) {
            console.warn('Auto-recovery from local mirror skipped:', err);
          }
        }
      }

      applyWorkspaceState(data);

      if (data.user.role === 'admin') {
        const usersRes = await fetchAdminUsersApi(activeToken);
        setAdminUsers(usersRes.users);
      } else {
        setAdminUsers([]);
      }

      // Layer 2: Automatic non-destructive Cloud Firestore sync if Google Cloud is already connected
      const activeCloudUser = getCurrentCloudUser();
      if (activeCloudUser && activeCloudUser.emailVerified) {
        initialCloudSyncedForTokenRef.current = activeToken;
        void runBidirectionalCloudSync(activeToken, activeCloudUser, data).catch((err) => {
          console.warn('Background cloud sync warning:', err);
        });
      }
    } finally {
      setDataLoading(false);
    }
  };

  // Keep a fresh ref to the latest workspace snapshot for event-driven auto-sync
  useEffect(() => {
    if (!currentUser || !settings) {
      latestWorkspaceRef.current = null;
      return;
    }
    latestWorkspaceRef.current = {
      user: currentUser,
      appConfig,
      settings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    };
  }, [currentUser, appConfig, settings, obligations, payments, vehicles, vehicleExpenses]);

  // If Firebase Auth finishes hydrating slightly after login, sync once automatically
  useEffect(() => {
    if (
      !token ||
      !currentUser ||
      !settings ||
      dataLoading ||
      !cloudAuthReady ||
      !cloudUser ||
      !cloudUser.emailVerified ||
      initialCloudSyncedForTokenRef.current === token
    ) {
      return;
    }
    initialCloudSyncedForTokenRef.current = token;
    const currentSnapshot: WorkspaceResponse = {
      user: currentUser,
      appConfig,
      settings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    };
    void runBidirectionalCloudSync(token, cloudUser, currentSnapshot).catch((err) => {
      console.warn('Deferred cloud sync warning:', err);
    });
  }, [token, currentUser, settings, dataLoading, cloudAuthReady, cloudUser]);

  // Live Firestore cross-device subscription: receives changes made on mobile/other devices in real time
  useEffect(() => {
    if (
      !token ||
      !currentUser ||
      dataLoading ||
      !cloudAuthReady ||
      !cloudUser ||
      !cloudUser.emailVerified
    ) {
      return;
    }

    let cancelled = false;
    const unsubscribe = subscribeCloudWorkspace(
      cloudUser,
      (partial) => {
        if (cancelled) return;
        void restoreWorkspaceApi(token, {
          ...partial,
          mergeNewer: true,
        })
          .then((res) => {
            if (cancelled) return;
            applyWorkspaceState(res.workspace);
            setLastSyncedAt(new Date().toISOString());
            setCloudSyncError(null);
          })
          .catch((err) => {
            console.warn('Live cloud merge warning:', err);
          });
      },
      (err) => {
        console.warn('Live cloud listener warning:', err);
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [token, currentUser?.id, dataLoading, cloudAuthReady, cloudUser?.uid, cloudUser?.emailVerified]);

  // Auto-reconcile when returning to the app (mobile PWA resume) or regaining internet connection
  useEffect(() => {
    if (!token || !cloudAuthReady || !cloudUser || !cloudUser.emailVerified) return;

    const triggerAutoSync = (force: boolean) => {
      const snap = latestWorkspaceRef.current;
      if (!snap || cloudSyncInFlightRef.current) return;
      const elapsed = Date.now() - lastAutoSyncMsRef.current;
      if (!force && !hasPendingCloudSync() && elapsed < 15000) return;
      void runBidirectionalCloudSync(token, cloudUser, snap).catch((err) => {
        console.warn('Auto cloud reconcile warning:', err);
      });
    };

    const handleOnline = () => triggerAutoSync(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerAutoSync(false);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [token, cloudAuthReady, cloudUser]);

  const handleAuthenticated = (session: AuthSessionResponse) => {
    initialCloudSyncedForTokenRef.current = null;
    setToken(session.token);
    setCurrentUser(session.user);
    setAppConfig(session.appConfig);
    setSettings(session.settings);
    setActiveTab('overview');
    void loadWorkspace(session.token);
  };

  const handleSignOut = () => {
    setToken(null);
    setCurrentUser(null);
    setSettings(null);
    setObligations([]);
    setPayments([]);
    setVehicles([]);
    setVehicleExpenses([]);
    setAdminUsers([]);
    setActiveTab('overview');
    void refreshAuthStatus();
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
    return Array.from(years).sort((a, b) => a.localeCompare(b));
  }, [obligations, payments]);

  const obligationMatchesYear = (ob: Obligation, targetYearStr: string): boolean => {
    if (targetYearStr === 'all') return true;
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
        statusLoading={statusLoading}
        statusError={statusError}
        onRetryStatus={() => void refreshAuthStatus()}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const updateMirrorAfterMutation = (
    next: {
      settings?: UserPlanSettings;
      obligations?: Obligation[];
      payments?: PaymentRecord[];
      vehicles?: Vehicle[];
      vehicleExpenses?: VehicleExpense[];
    },
    allowEmptyOverwrite = false,
  ) => {
    saveWorkspaceMirror(
      currentUser.username,
      {
        settings: next.settings ?? effectiveSettings,
        obligations: next.obligations ?? obligations,
        payments: next.payments ?? payments,
        vehicles: next.vehicles ?? vehicles,
        vehicleExpenses: next.vehicleExpenses ?? vehicleExpenses,
      },
      { allowEmptyOverwrite },
    );
  };

  const mirrorToCloudSafely = (task: (fbUser: FirebaseUser) => Promise<void>) => {
    const activeFbUser = cloudUser ?? getCurrentCloudUser();
    if (!activeFbUser || !activeFbUser.emailVerified) return;
    void task(activeFbUser)
      .then(() => {
        setLastSyncedAt(new Date().toISOString());
        setCloudSyncError(null);
      })
      .catch((err) => {
        console.warn('Cloud mirror warning:', err);
        markPendingCloudSync(true);
        setCloudSyncError(
          'Uma alteração ficou pendente de envio para a nuvem. Clique em "Sincronizar Agora" assim que tiver ligação estável.',
        );
      });
  };

  const handleSaveObligation = async (draft: ObligationDraftInput) => {
    if (editingObligation) {
      const res = await updateObligationApi(token, editingObligation.id, draft);
      const nextObligations = obligations
        .map((o) => (o.id === editingObligation.id ? res.obligation : o))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
      setObligations(nextObligations);
      updateMirrorAfterMutation({ obligations: nextObligations });
      mirrorToCloudSafely((fb) => syncCloudUpsertObligation(fb, res.obligation));
    } else {
      const res = await createObligationApi(token, draft);
      const nextObligations = [...obligations, res.obligation].sort((a, b) =>
        a.nextDueDate.localeCompare(b.nextDueDate),
      );
      setObligations(nextObligations);
      updateMirrorAfterMutation({ obligations: nextObligations });
      mirrorToCloudSafely((fb) => syncCloudUpsertObligation(fb, res.obligation));
    }
  };

  const handleCreateObligationDirect = async (draft: ObligationDraftInput) => {
    const res = await createObligationApi(token, draft);
    const nextObligations = [...obligations, res.obligation].sort((a, b) =>
      a.nextDueDate.localeCompare(b.nextDueDate),
    );
    setObligations(nextObligations);
    updateMirrorAfterMutation({ obligations: nextObligations });
    mirrorToCloudSafely((fb) => syncCloudUpsertObligation(fb, res.obligation));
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
    updateMirrorAfterMutation({ obligations: nextObligations, payments: nextPayments });
    mirrorToCloudSafely((fb) => syncCloudCreatePayment(fb, res.obligation, res.payment));
  };

  const handleDeleteObligation = async (id: string) => {
    await deleteObligationApi(token, id);
    const nextObligations = obligations.filter((o) => o.id !== id);
    setObligations(nextObligations);
    setConfirmDeleteId(null);
    updateMirrorAfterMutation({ obligations: nextObligations }, true);
    mirrorToCloudSafely((fb) => syncCloudDeleteObligation(fb, id));
  };

  const handleUpdateAlertDays = async (days: number) => {
    const res = await saveUserPlanSettings(token, {
      monthlyBudget: effectiveSettings.monthlyBudget,
      payoffStrategy: effectiveSettings.payoffStrategy,
      defaultAlertDays: days,
      currency: effectiveSettings.currency,
    });
    setSettings(res.settings);
    updateMirrorAfterMutation({ settings: res.settings });
    mirrorToCloudSafely((fb) => syncCloudSaveSettings(fb, res.settings));
  };

  const handleSavePlanSettings = async (updates: {
    monthlyBudget: number;
    payoffStrategy: PayoffStrategy;
    defaultAlertDays: number;
    currency: CurrencyCode;
  }) => {
    const res = await saveUserPlanSettings(token, updates);
    setSettings(res.settings);
    updateMirrorAfterMutation({ settings: res.settings });
    mirrorToCloudSafely((fb) => syncCloudSaveSettings(fb, res.settings));
  };

  const handleDeletePayment = async (paymentId: string) => {
    await deletePaymentApi(token, paymentId);
    const nextPayments = payments.filter((p) => p.id !== paymentId);
    setPayments(nextPayments);
    updateMirrorAfterMutation({ payments: nextPayments }, true);
    mirrorToCloudSafely((fb) => syncCloudDeletePayment(fb, paymentId));
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      const res = await seedSamplesApi(token);
      const nextObligations = [...obligations, ...res.obligations].sort((a, b) =>
        a.nextDueDate.localeCompare(b.nextDueDate),
      );
      setObligations(nextObligations);
      updateMirrorAfterMutation({ obligations: nextObligations });
      mirrorToCloudSafely(async (fb) => {
        for (const ob of res.obligations) {
          await syncCloudUpsertObligation(fb, ob);
        }
      });
    } finally {
      setSeeding(false);
    }
  };

  // Vehicle Handlers
  const handleCreateVehicle = async (draft: VehicleDraftInput) => {
    const res = await createVehicleApi(token, draft);
    const nextVehicles = [...vehicles, res.vehicle].sort((a, b) => a.name.localeCompare(b.name));
    setVehicles(nextVehicles);
    updateMirrorAfterMutation({ vehicles: nextVehicles });
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicle(fb, res.vehicle));
  };

  const handleUpdateVehicle = async (id: string, draft: VehicleDraftInput) => {
    const res = await updateVehicleApi(token, id, draft);
    const nextVehicles = vehicles
      .map((v) => (v.id === id ? res.vehicle : v))
      .sort((a, b) => a.name.localeCompare(b.name));
    setVehicles(nextVehicles);
    updateMirrorAfterMutation({ vehicles: nextVehicles });
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicle(fb, res.vehicle));
  };

  const handleDeleteVehicle = async (id: string) => {
    const relatedIds = vehicleExpenses.filter((ve) => ve.vehicleId === id).map((ve) => ve.id);
    await deleteVehicleApi(token, id);
    const nextVehicles = vehicles.filter((v) => v.id !== id);
    const nextExpenses = vehicleExpenses.filter((ve) => ve.vehicleId !== id);
    setVehicles(nextVehicles);
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicles: nextVehicles, vehicleExpenses: nextExpenses }, true);
    mirrorToCloudSafely((fb) => syncCloudDeleteVehicle(fb, id, relatedIds));
  };

  const handleCreateVehicleExpense = async (draft: VehicleExpenseDraftInput) => {
    const res = await createVehicleExpenseApi(token, draft);
    const nextExpenses = [res.expense, ...vehicleExpenses].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicleExpenses: nextExpenses });
    const parentVeh = vehicles.find((v) => v.id === res.expense.vehicleId);
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicleExpense(fb, res.expense, parentVeh));
  };

  const handleCreateVehicleExpensesBatch = async (drafts: VehicleExpenseDraftInput[]) => {
    if (drafts.length === 0) return;
    const created: VehicleExpense[] = [];
    for (const draft of drafts) {
      const res = await createVehicleExpenseApi(token, draft);
      created.push(res.expense);
    }
    const nextExpenses = [...created, ...vehicleExpenses].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicleExpenses: nextExpenses });
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicleExpensesBatch(fb, created, vehicles));
  };

  const handleUpdateVehicleExpense = async (id: string, draft: VehicleExpenseDraftInput) => {
    const res = await updateVehicleExpenseApi(token, id, draft);
    const nextExpenses = vehicleExpenses
      .map((ve) => (ve.id === id ? res.expense : ve))
      .sort((a, b) => b.date.localeCompare(a.date));
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicleExpenses: nextExpenses });
    const parentVeh = vehicles.find((v) => v.id === res.expense.vehicleId);
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicleExpense(fb, res.expense, parentVeh));
  };

  const handleToggleVehicleExpensePaid = async (id: string, isPaid: boolean) => {
    const res = await toggleVehicleExpensePaidApi(token, id, isPaid);
    const nextExpenses = vehicleExpenses.map((ve) => (ve.id === id ? res.expense : ve));
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicleExpenses: nextExpenses });
    const parentVeh = vehicles.find((v) => v.id === res.expense.vehicleId);
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicleExpense(fb, res.expense, parentVeh));
  };

  const handlePayVehicleExpenseInstallment = async (
    id: string,
    options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
  ) => {
    const res = await payVehicleExpenseInstallmentApi(token, id, options);
    const nextExpenses = vehicleExpenses.map((ve) => (ve.id === id ? res.expense : ve));
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicleExpenses: nextExpenses });
    const parentVeh = vehicles.find((v) => v.id === res.expense.vehicleId);
    mirrorToCloudSafely((fb) => syncCloudUpsertVehicleExpense(fb, res.expense, parentVeh));
  };

  const handleDeleteVehicleExpense = async (id: string) => {
    await deleteVehicleExpenseApi(token, id);
    const nextExpenses = vehicleExpenses.filter((ve) => ve.id !== id);
    setVehicleExpenses(nextExpenses);
    updateMirrorAfterMutation({ vehicleExpenses: nextExpenses }, true);
    mirrorToCloudSafely((fb) => syncCloudDeleteVehicleExpense(fb, id));
  };

  // Cloud & Backup Handlers
  const handleConnectGoogleCloud = async () => {
    setCloudConnecting(true);
    setCloudSyncError(null);
    try {
      const fbUser = await connectGoogleCloud();
      setCloudUser(fbUser);
      setCloudPromptDismissed(false);
      initialCloudSyncedForTokenRef.current = token;
      const currentSnapshot: WorkspaceResponse = {
        user: currentUser,
        appConfig,
        settings: effectiveSettings,
        obligations,
        payments,
        vehicles,
        vehicleExpenses,
      };
      await runBidirectionalCloudSync(token, fbUser, currentSnapshot);
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleSyncCloudNow = async (): Promise<{ pulled: number; uploaded: number }> => {
    const fbUser = cloudUser ?? getCurrentCloudUser();
    if (!fbUser) {
      throw new Error('Nenhuma conta Google ligada.');
    }
    const currentSnapshot: WorkspaceResponse = {
      user: currentUser,
      appConfig,
      settings: effectiveSettings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    };
    const res = await runBidirectionalCloudSync(token, fbUser, currentSnapshot);
    return { pulled: res.pulled, uploaded: res.uploaded };
  };

  const handleDisconnectGoogleCloud = async () => {
    await disconnectGoogleCloud();
    setCloudUser(null);
    setLastSyncedAt(null);
    setCloudSyncError(null);
    markPendingCloudSync(false);
  };

  const handleExportBackup = () => {
    exportBackupJsonFile(currentUser.username, {
      settings: effectiveSettings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    });
  };

  const handleImportBackup = async (payload: WorkspaceRestorePayload) => {
    const res = await restoreWorkspaceApi(token, payload);
    applyWorkspaceState(res.workspace);
    const activeFbUser = cloudUser ?? getCurrentCloudUser();
    if (activeFbUser && activeFbUser.emailVerified) {
      void runBidirectionalCloudSync(token, activeFbUser, res.workspace).catch((err) => {
        console.warn('Cloud sync after import warning:', err);
      });
    }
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
      username?: string;
      displayName?: string;
      password?: string;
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
    newUsername: string;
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
    if (ownNewPw.length < 4) {
      setOwnPwError('A nova palavra-passe deve ter pelo menos 4 caracteres.');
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

        {/* Cloud Backup, Install & Environment Controls inside Sidebar (kept out of top header) */}
        <div className="px-3 pb-2 space-y-2">
          <button
            type="button"
            onClick={() => {
              setBackupModalOpen(true);
              setMobileNavOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Cloud className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span className="truncate">Nuvem e Cópia</span>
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
                onClick={handleSignOut}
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

          {cloudAuthReady && !cloudUser && !cloudPromptDismissed && (
            <div className="bg-white dark:bg-[#111827] border border-teal-200 dark:border-teal-800/60 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <Cloud className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5 sm:mt-0" />
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Sincronize os seus lançamentos entre dispositivos:
                  </span>{' '}
                  ligue a mesma conta Google no telemóvel e no computador para partilhar todas as
                  despesas automaticamente na base de dados na nuvem.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={cloudConnecting || cloudSyncing}
                  onClick={() => {
                    void handleConnectGoogleCloud().catch((err) => {
                      setCloudSyncError(
                        err instanceof Error
                          ? err.message
                          : 'Não foi possível ligar a conta Google neste momento.',
                      );
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  {cloudConnecting || cloudSyncing ? 'A ligar...' : 'Ligar Conta Google'}
                </button>
                <button
                  type="button"
                  onClick={() => setCloudPromptDismissed(true)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                  aria-label="Ocultar aviso de sincronização"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {cloudSyncError && (
            <div
              role="alert"
              className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{cloudSyncError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {cloudUser && (
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={() => {
                      void handleSyncCloudNow().catch(() => {
                        // Error state already set by runBidirectionalCloudSync
                      });
                    }}
                    className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {cloudSyncing ? 'A sincronizar...' : 'Sincronizar Agora'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCloudSyncError(null)}
                  className="p-1 text-amber-700 dark:text-amber-300 hover:opacity-75 cursor-pointer"
                  aria-label="Fechar aviso"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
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
                    {formatCurrency(planSummary.totalDebtBalance, currency)}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                    {yearFilter === 'all'
                      ? 'Cartões e financiamentos ativos'
                      : `Cartões e financiamentos · ${yearFilter}`}
                  </span>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Compromisso Mensal
                  </span>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                    {formatCurrency(planSummary.requiredMonthlyMinimum, currency)}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
                    Orçamento: {formatCurrency(effectiveSettings.monthlyBudget, currency)}/mês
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
                                  <div className="text-xs text-slate-600 dark:text-slate-300">
                                    Recorrente ·{' '}
                                    <span className="font-mono tabular-nums">
                                      {ob.paidInstallments} meses pagos
                                    </span>
                                  </div>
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
      />

      <PaymentModal
        obligation={payingObligation}
        currency={currency}
        onClose={() => setPayingObligation(null)}
        onConfirm={handleConfirmPayment}
      />

      <DataProtectionModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        cloudUser={toCloudUserInfo(cloudUser)}
        cloudSyncing={cloudSyncing}
        lastSyncedAt={lastSyncedAt}
        recordSummary={{
          obligations: obligations.length,
          payments: payments.length,
          vehicles: vehicles.length,
          vehicleExpenses: vehicleExpenses.length,
        }}
        onConnectCloud={handleConnectGoogleCloud}
        onSyncCloudNow={handleSyncCloudNow}
        onDisconnectCloud={handleDisconnectGoogleCloud}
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
                  placeholder="Mínimo 4 caracteres"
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
