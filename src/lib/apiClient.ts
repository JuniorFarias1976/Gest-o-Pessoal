import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  DEFAULT_APP_CONFIG,
  type AppConfig,
  type AuthUser,
  type CurrencyCode,
  type EnvironmentTheme,
  type Obligation,
  type ObligationCategory,
  type ObligationKind,
  type ObligationStatus,
  type PaymentRecord,
  type PayoffStrategy,
  type UserPlanSettings,
  type UserRole,
  type Vehicle,
  type VehicleExpense,
  type VehicleExpenseCategory,
} from '../types/finance';
import { addMonthsISO, buildSampleObligations, getTodayISO } from './financeUtils';
import {
  OperationType,
  auth,
  db,
  getSecondaryAuth,
  handleFirestoreError,
} from './firebase';

const SYNTHETIC_EMAIL_DOMAIN = 'gestaopessoal.app';

export class AuthProviderNotEnabledError extends Error {
  constructor() {
    super(
      'O método de início de sessão "Email/Password" ainda não está ativado no Firebase Console. Ative-o uma única vez no painel do Firebase e tente novamente.',
    );
    this.name = 'AuthProviderNotEnabledError';
  }
}

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  appName: string;
  appSubtitle: string;
  environmentTheme: EnvironmentTheme;
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
  appConfig: AppConfig;
  settings: UserPlanSettings;
}

export interface WorkspaceResponse {
  user: AuthUser;
  appConfig: AppConfig;
  settings: UserPlanSettings;
  obligations: Obligation[];
  payments: PaymentRecord[];
  vehicles: Vehicle[];
  vehicleExpenses: VehicleExpense[];
}

export interface WorkspaceRestorePayload {
  settings?: Partial<UserPlanSettings>;
  obligations?: Partial<Obligation>[];
  payments?: Partial<PaymentRecord>[];
  vehicles?: Partial<Vehicle>[];
  vehicleExpenses?: Partial<VehicleExpense>[];
  overwriteSettings?: boolean;
  mergeNewer?: boolean;
}

export interface WorkspaceRestoreResponse {
  restored: {
    obligations: number;
    payments: number;
    vehicles: number;
    vehicleExpenses: number;
  };
  workspace: WorkspaceResponse;
}

export interface VehicleDraftInput {
  name: string;
  plate: string;
  year: number;
  notes: string;
}

export interface VehicleExpenseDraftInput {
  vehicleId: string;
  category: VehicleExpenseCategory;
  title: string;
  provider: string;
  amount: number;
  date: string;
  dueDate: string;
  isPaid: boolean;
  odometerKm: number;
  downPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  notes: string;
}

export interface ObligationDraftInput {
  title: string;
  provider: string;
  category: ObligationCategory;
  kind: ObligationKind;
  installmentAmount: number;
  totalAmount: number;
  remainingAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  interestRateMonthly: number;
  nextDueDate: string;
  alertDaysBefore: number;
  status: ObligationStatus;
  notes: string;
}

export interface LiveWorkspaceCallbacks {
  onAccount: (user: AuthUser, settings: UserPlanSettings) => void;
  onAppConfig: (config: AppConfig) => void;
  onObligations: (obligations: Obligation[]) => void;
  onPayments: (payments: PaymentRecord[]) => void;
  onVehicles: (vehicles: Vehicle[]) => void;
  onVehicleExpenses: (expenses: VehicleExpense[]) => void;
  onAccountRevoked: () => void;
}

function usernameToSyntheticEmail(username: string): string {
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{2,40}$/.test(clean)) {
    throw new Error(
      'O nome de utilizador deve ter 2 a 40 caracteres (apenas letras, números, ponto, hífen ou underscore).',
    );
  }
  return `${clean}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

function getFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return '';
}

function translateAuthError(error: unknown): Error {
  const code = getFirebaseErrorCode(error);
  switch (code) {
    case 'auth/operation-not-allowed':
      return new AuthProviderNotEnabledError();
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return new Error('Utilizador ou palavra-passe incorretos.');
    case 'auth/weak-password':
      return new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
    case 'auth/email-already-in-use':
      return new Error('Este nome de utilizador já existe. Escolha outro nome de utilizador.');
    case 'auth/too-many-requests':
      return new Error('Demasiadas tentativas seguidas. Aguarde alguns minutos e tente novamente.');
    case 'auth/network-request-failed':
      return new Error('Sem ligação à internet. Verifique a rede e tente novamente.');
    case 'auth/requires-recent-login':
      return new Error(
        'Por segurança, termine sessão e volte a entrar antes de alterar a palavra-passe.',
      );
    default:
      return error instanceof Error ? error : new Error('Erro ao autenticar utilizador.');
  }
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return undefined;
}

function clampString(val: unknown, max: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, max);
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function sanitizeIsoDate(val: unknown, fallback = getTodayISO()): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return BLUEPRINT_LIMITS.DATE_PATTERN.test(s) ? s : fallback;
}

function sanitizeOptionalIsoDate(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return BLUEPRINT_LIMITS.DATE_PATTERN.test(s) ? s : '';
}

function sanitizeCategory(val: unknown): ObligationCategory {
  if (
    val === 'cards' ||
    val === 'gym' ||
    val === 'telecom' ||
    val === 'financing' ||
    val === 'other'
  ) {
    return val;
  }
  return 'other';
}

function sanitizeKind(val: unknown): ObligationKind {
  if (val === 'installment' || val === 'card_debt' || val === 'recurring') {
    return val;
  }
  return 'installment';
}

function sanitizeStatus(val: unknown): ObligationStatus {
  if (val === 'active' || val === 'paid_off' || val === 'paused') {
    return val;
  }
  return 'active';
}

function sanitizeCurrency(val: unknown): CurrencyCode {
  if (val === 'EUR' || val === 'BRL' || val === 'USD') {
    return val;
  }
  return 'EUR';
}

function sanitizeStrategy(val: unknown): PayoffStrategy {
  if (val === 'avalanche' || val === 'snowball' || val === 'due_date') {
    return val;
  }
  return 'avalanche';
}

function sanitizeTheme(val: unknown): EnvironmentTheme {
  return val === 'classic' ? 'classic' : 'executive';
}

function sanitizeVehicleCategory(val: unknown): VehicleExpenseCategory {
  if (
    val === 'iuc' ||
    val === 'inspection' ||
    val === 'insurance' ||
    val === 'installment' ||
    val === 'workshop' ||
    val === 'fuel' ||
    val === 'tolls' ||
    val === 'other'
  ) {
    return val;
  }
  return 'other';
}

function sanitizeDocId(rawId: unknown, fallbackCollectionPath: string): string {
  if (typeof rawId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(rawId)) {
    return rawId;
  }
  return doc(collection(db, fallbackCollectionPath)).id;
}

function requireCurrentUid(expectedToken?: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('A sessão expirou. Inicie sessão novamente.');
  }
  if (expectedToken && expectedToken !== uid) {
    return uid;
  }
  return uid;
}

function mapAppConfigDoc(data: DocumentData | undefined): AppConfig {
  if (!data) return { ...DEFAULT_APP_CONFIG };
  const cats = Array.isArray(data.enabledCategories)
    ? (data.enabledCategories.filter((c: unknown) =>
        ['cards', 'gym', 'telecom', 'financing', 'other'].includes(String(c)),
      ) as ObligationCategory[])
    : DEFAULT_APP_CONFIG.enabledCategories;

  return {
    appName: clampString(data.appName, BLUEPRINT_LIMITS.APP_NAME_MAX, DEFAULT_APP_CONFIG.appName) || DEFAULT_APP_CONFIG.appName,
    appSubtitle: clampString(
      data.appSubtitle,
      BLUEPRINT_LIMITS.APP_SUBTITLE_MAX,
      DEFAULT_APP_CONFIG.appSubtitle,
    ),
    environmentTheme: sanitizeTheme(data.environmentTheme),
    defaultCurrency: sanitizeCurrency(data.defaultCurrency),
    defaultAlertDays: clampInt(data.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
    defaultPayoffStrategy: sanitizeStrategy(data.defaultPayoffStrategy),
    defaultMonthlyBudget: clampNumber(data.defaultMonthlyBudget, 0, BLUEPRINT_LIMITS.MAX_BUDGET, 850),
    allowSampleDataButton:
      typeof data.allowSampleDataButton === 'boolean' ? data.allowSampleDataButton : true,
    enabledCategories: cats.length > 0 ? cats : DEFAULT_APP_CONFIG.enabledCategories,
    maintenanceNotice: clampString(data.maintenanceNotice, BLUEPRINT_LIMITS.NOTICE_MAX, ''),
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapAccountDoc(id: string, data: DocumentData): { user: AuthUser; settings: UserPlanSettings } {
  const user: AuthUser = {
    id,
    username: clampString(data.username, BLUEPRINT_LIMITS.USERNAME_MAX, 'utilizador'),
    displayName: clampString(data.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, 'Utilizador'),
    role: data.role === 'admin' ? 'admin' : 'user',
    isActive: data.isActive !== false,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };

  const settings: UserPlanSettings = {
    ownerId: id,
    monthlyBudget: clampNumber(data.monthlyBudget, 0, BLUEPRINT_LIMITS.MAX_BUDGET, 850),
    payoffStrategy: sanitizeStrategy(data.payoffStrategy),
    defaultAlertDays: clampInt(data.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
    currency: sanitizeCurrency(data.currency),
    updatedAt: timestampToIso(data.updatedAt),
  };

  return { user, settings };
}

function mapObligationDoc(id: string, data: DocumentData): Obligation {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    title: clampString(data.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Obrigação'),
    provider: clampString(data.provider, BLUEPRINT_LIMITS.PROVIDER_MAX, ''),
    category: sanitizeCategory(data.category),
    kind: sanitizeKind(data.kind),
    installmentAmount: clampNumber(data.installmentAmount, 0, BLUEPRINT_LIMITS.MAX_BUDGET, 0),
    totalAmount: clampNumber(data.totalAmount, 0, 100000000, 0),
    remainingAmount: clampNumber(data.remainingAmount, 0, 100000000, 0),
    totalInstallments: clampInt(data.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    paidInstallments: clampInt(data.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    interestRateMonthly: clampNumber(data.interestRateMonthly, 0, BLUEPRINT_LIMITS.MAX_INTEREST, 0),
    nextDueDate: sanitizeIsoDate(data.nextDueDate),
    alertDaysBefore: clampInt(data.alertDaysBefore, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
    status: sanitizeStatus(data.status),
    notes: clampString(data.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapPaymentDoc(id: string, data: DocumentData): PaymentRecord {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    obligationId: String(data.obligationId ?? ''),
    obligationTitle: clampString(data.obligationTitle, BLUEPRINT_LIMITS.TITLE_MAX, 'Pagamento'),
    category: sanitizeCategory(data.category),
    amount: clampNumber(data.amount, 0.01, 100000000, 0.01),
    paidDate: sanitizeIsoDate(data.paidDate),
    installmentNumber: clampInt(data.installmentNumber, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    note: clampString(data.note, BLUEPRINT_LIMITS.PAYMENT_NOTE_MAX, ''),
    createdAt: timestampToIso(data.createdAt),
  };
}

function mapVehicleDoc(id: string, data: DocumentData): Vehicle {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    name: clampString(data.name, 80, 'Veículo'),
    plate: clampString(data.plate, 20, ''),
    year: clampInt(data.year, 0, 2100, 0),
    notes: clampString(data.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapVehicleExpenseDoc(id: string, data: DocumentData): VehicleExpense {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    vehicleId: String(data.vehicleId ?? ''),
    category: sanitizeVehicleCategory(data.category),
    title: clampString(data.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Despesa'),
    provider: clampString(data.provider, BLUEPRINT_LIMITS.PROVIDER_MAX, ''),
    amount: clampNumber(data.amount, 0, 100000000, 0),
    date: sanitizeIsoDate(data.date),
    dueDate: sanitizeOptionalIsoDate(data.dueDate),
    isPaid: Boolean(data.isPaid),
    odometerKm: clampInt(data.odometerKm, 0, 10000000, 0),
    downPayment: clampNumber(data.downPayment, 0, 100000000, 0),
    totalInstallments: clampInt(data.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    paidInstallments: clampInt(data.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    notes: clampString(data.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

// =============================================================================
// AUTHENTICATION & BOOTSTRAP (100% Client-Side Firebase Auth + Firestore)
// =============================================================================

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const path = 'appMeta/setup';
  try {
    let snap;
    try {
      snap = await getDocFromServer(doc(db, 'appMeta', 'setup'));
    } catch {
      snap = await getDoc(doc(db, 'appMeta', 'setup'));
    }

    if (!snap.exists()) {
      return {
        needsAdminSetup: true,
        appName: DEFAULT_APP_CONFIG.appName,
        appSubtitle: DEFAULT_APP_CONFIG.appSubtitle,
        environmentTheme: DEFAULT_APP_CONFIG.environmentTheme,
      };
    }

    const data = snap.data();
    return {
      needsAdminSetup: !data?.initialized,
      appName: clampString(data?.appName, BLUEPRINT_LIMITS.APP_NAME_MAX, DEFAULT_APP_CONFIG.appName) || DEFAULT_APP_CONFIG.appName,
      appSubtitle: clampString(
        data?.appSubtitle,
        BLUEPRINT_LIMITS.APP_SUBTITLE_MAX,
        DEFAULT_APP_CONFIG.appSubtitle,
      ),
      environmentTheme: sanitizeTheme(data?.environmentTheme),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function bootstrapInitialAdmin(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AuthSessionResponse> {
  const cleanUsername = payload.username.trim();
  const cleanUsernameLower = cleanUsername.toLowerCase();
  const syntheticEmail = usernameToSyntheticEmail(cleanUsername);
  const displayName =
    clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, '') || 'Administrador';

  if (payload.password.length < 6) {
    throw new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
  }

  // Ensure setup has not already been initialized
  const metaRef = doc(db, 'appMeta', 'setup');
  let metaSnap;
  try {
    metaSnap = await getDocFromServer(metaRef);
  } catch {
    metaSnap = await getDoc(metaRef);
  }
  if (metaSnap.exists()) {
    throw new Error('O administrador inicial já foi configurado. Inicie sessão com a sua conta.');
  }

  let uid = '';
  try {
    const cred = await createUserWithEmailAndPassword(auth, syntheticEmail, payload.password);
    uid = cred.user.uid;
  } catch (error) {
    if (getFirebaseErrorCode(error) === 'auth/email-already-in-use') {
      // Allows cleanly re-initializing a wiped Firestore v2 namespace with the same username/password
      try {
        const existingCred = await signInWithEmailAndPassword(
          auth,
          syntheticEmail,
          payload.password,
        );
        uid = existingCred.user.uid;
      } catch (signInErr) {
        throw translateAuthError(signInErr);
      }
    } else {
      throw translateAuthError(error);
    }
  }

  const nowTs = serverTimestamp();
  const batch = writeBatch(db);

  batch.set(metaRef, {
    initialized: true,
    appName: DEFAULT_APP_CONFIG.appName,
    appSubtitle: DEFAULT_APP_CONFIG.appSubtitle,
    environmentTheme: DEFAULT_APP_CONFIG.environmentTheme,
    updatedAt: nowTs,
  });

  batch.set(doc(db, 'appSettings', 'global'), {
    appName: DEFAULT_APP_CONFIG.appName,
    appSubtitle: DEFAULT_APP_CONFIG.appSubtitle,
    environmentTheme: DEFAULT_APP_CONFIG.environmentTheme,
    defaultCurrency: DEFAULT_APP_CONFIG.defaultCurrency,
    defaultAlertDays: DEFAULT_APP_CONFIG.defaultAlertDays,
    defaultPayoffStrategy: DEFAULT_APP_CONFIG.defaultPayoffStrategy,
    defaultMonthlyBudget: DEFAULT_APP_CONFIG.defaultMonthlyBudget,
    allowSampleDataButton: DEFAULT_APP_CONFIG.allowSampleDataButton,
    enabledCategories: [...DEFAULT_APP_CONFIG.enabledCategories],
    maintenanceNotice: '',
    updatedBy: uid,
    updatedAt: nowTs,
  });

  batch.set(doc(db, 'appAdmins', uid), {
    uid,
    grantedBy: uid,
    createdAt: nowTs,
  });

  batch.set(doc(db, 'accounts', uid), {
    ownerId: uid,
    username: cleanUsername,
    usernameLower: cleanUsernameLower,
    displayName,
    role: 'admin',
    isActive: true,
    monthlyBudget: DEFAULT_APP_CONFIG.defaultMonthlyBudget,
    payoffStrategy: DEFAULT_APP_CONFIG.defaultPayoffStrategy,
    defaultAlertDays: DEFAULT_APP_CONFIG.defaultAlertDays,
    currency: DEFAULT_APP_CONFIG.defaultCurrency,
    createdAt: nowTs,
    updatedAt: nowTs,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}`);
  }

  const user: AuthUser = {
    id: uid,
    username: cleanUsername,
    displayName,
    role: 'admin',
    isActive: true,
  };
  const settings: UserPlanSettings = {
    ownerId: uid,
    monthlyBudget: DEFAULT_APP_CONFIG.defaultMonthlyBudget,
    payoffStrategy: DEFAULT_APP_CONFIG.defaultPayoffStrategy,
    defaultAlertDays: DEFAULT_APP_CONFIG.defaultAlertDays,
    currency: DEFAULT_APP_CONFIG.defaultCurrency,
  };

  return {
    token: uid,
    user,
    appConfig: { ...DEFAULT_APP_CONFIG, updatedBy: uid },
    settings,
  };
}

export async function loginWithCredentials(payload: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const syntheticEmail = usernameToSyntheticEmail(payload.username);
  if (!payload.password) {
    throw new Error('Introduza a palavra-passe.');
  }

  let uid = '';
  try {
    const cred = await signInWithEmailAndPassword(auth, syntheticEmail, payload.password);
    uid = cred.user.uid;
  } catch (error) {
    throw translateAuthError(error);
  }

  let accountSnap;
  let configSnap;
  try {
    [accountSnap, configSnap] = await Promise.all([
      getDoc(doc(db, 'accounts', uid)),
      getDoc(doc(db, 'appSettings', 'global')),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${uid}`);
  }

  if (!accountSnap.exists()) {
    await signOut(auth).catch(() => {});
    throw new Error('Esta conta não existe ou foi removida pelo administrador.');
  }

  const { user, settings } = mapAccountDoc(uid, accountSnap.data());
  if (!user.isActive) {
    await signOut(auth).catch(() => {});
    throw new Error('Esta conta encontra-se desativada. Contacte o administrador.');
  }

  const appConfig = mapAppConfigDoc(configSnap.exists() ? configSnap.data() : undefined);
  return {
    token: uid,
    user,
    appConfig,
    settings,
  };
}

export async function signOutSession(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors
  }
}

// =============================================================================
// WORKSPACE LOAD & REAL-TIME SYNC (Instant cross-device sync via onSnapshot)
// =============================================================================

export async function fetchWorkspace(token: string): Promise<WorkspaceResponse> {
  const uid = requireCurrentUid(token);
  try {
    const [accSnap, cfgSnap, obSnap, paySnap, vehSnap, expSnap] = await Promise.all([
      getDoc(doc(db, 'accounts', uid)),
      getDoc(doc(db, 'appSettings', 'global')),
      getDocs(
        query(collection(db, 'accounts', uid, 'obligations'), where('ownerId', '==', uid), limit(500)),
      ),
      getDocs(
        query(collection(db, 'accounts', uid, 'payments'), where('ownerId', '==', uid), limit(500)),
      ),
      getDocs(
        query(collection(db, 'accounts', uid, 'vehicles'), where('ownerId', '==', uid), limit(500)),
      ),
      getDocs(
        query(
          collection(db, 'accounts', uid, 'vehicleExpenses'),
          where('ownerId', '==', uid),
          limit(500),
        ),
      ),
    ]);

    if (!accSnap.exists()) {
      throw new Error('Conta de utilizador não encontrada.');
    }

    const { user, settings } = mapAccountDoc(uid, accSnap.data());
    const appConfig = mapAppConfigDoc(cfgSnap.exists() ? cfgSnap.data() : undefined);
    const obligations = obSnap.docs
      .map((d) => mapObligationDoc(d.id, d.data()))
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    const payments = paySnap.docs
      .map((d) => mapPaymentDoc(d.id, d.data()))
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
    const vehicles = vehSnap.docs
      .map((d) => mapVehicleDoc(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name));
    const vehicleExpenses = expSnap.docs
      .map((d) => mapVehicleExpenseDoc(d.id, d.data()))
      .sort((a, b) => b.date.localeCompare(a.date));

    return {
      user,
      appConfig,
      settings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `accounts/${uid}`);
  }
}

export function subscribeWorkspaceLive(
  token: string,
  callbacks: LiveWorkspaceCallbacks,
): () => void {
  const uid = auth.currentUser?.uid;
  if (!uid || (token && token !== uid)) {
    return () => {};
  }

  const safeError = (op: OperationType, path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch {
      // Logged in structured JSON via handleFirestoreError
    }
  };

  const unsubs: Array<() => void> = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'accounts', uid),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onAccountRevoked();
          return;
        }
        const mapped = mapAccountDoc(uid, snap.data());
        if (!mapped.user.isActive) {
          callbacks.onAccountRevoked();
          return;
        }
        callbacks.onAccount(mapped.user, mapped.settings);
      },
      safeError(OperationType.GET, `accounts/${uid}`),
    ),
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'appSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          callbacks.onAppConfig(mapAppConfigDoc(snap.data()));
        }
      },
      safeError(OperationType.GET, 'appSettings/global'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'accounts', uid, 'obligations'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapObligationDoc(d.id, d.data()))
          .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
        callbacks.onObligations(list);
      },
      safeError(OperationType.LIST, `accounts/${uid}/obligations`),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'accounts', uid, 'payments'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapPaymentDoc(d.id, d.data()))
          .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
        callbacks.onPayments(list);
      },
      safeError(OperationType.LIST, `accounts/${uid}/payments`),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'accounts', uid, 'vehicles'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapVehicleDoc(d.id, d.data()))
          .sort((a, b) => a.name.localeCompare(b.name));
        callbacks.onVehicles(list);
      },
      safeError(OperationType.LIST, `accounts/${uid}/vehicles`),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'accounts', uid, 'vehicleExpenses'),
        where('ownerId', '==', uid),
        limit(500),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => mapVehicleExpenseDoc(d.id, d.data()))
          .sort((a, b) => b.date.localeCompare(a.date));
        callbacks.onVehicleExpenses(list);
      },
      safeError(OperationType.LIST, `accounts/${uid}/vehicleExpenses`),
    ),
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

// =============================================================================
// JSON BACKUP RESTORE (Additive Import)
// =============================================================================

export async function restoreWorkspaceApi(
  token: string,
  payload: WorkspaceRestorePayload,
): Promise<WorkspaceRestoreResponse> {
  const uid = requireCurrentUid(token);
  const current = await fetchWorkspace(uid);

  const existingObIds = new Set(current.obligations.map((o) => o.id));
  const existingPayIds = new Set(current.payments.map((p) => p.id));
  const existingVehIds = new Set(current.vehicles.map((v) => v.id));
  const existingExpIds = new Set(current.vehicleExpenses.map((e) => e.id));

  const restored = { obligations: 0, payments: 0, vehicles: 0, vehicleExpenses: 0 };

  // Write in chunks <= 400 operations per Firestore batch (max 500)
  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  const nowTs = serverTimestamp();

  if (payload.settings && payload.overwriteSettings) {
    ops.push((b) =>
      b.update(doc(db, 'accounts', uid), {
        monthlyBudget: clampNumber(
          payload.settings?.monthlyBudget,
          0,
          BLUEPRINT_LIMITS.MAX_BUDGET,
          current.settings.monthlyBudget,
        ),
        payoffStrategy: sanitizeStrategy(
          payload.settings?.payoffStrategy ?? current.settings.payoffStrategy,
        ),
        defaultAlertDays: clampInt(
          payload.settings?.defaultAlertDays,
          0,
          BLUEPRINT_LIMITS.MAX_ALERT_DAYS,
          current.settings.defaultAlertDays,
        ),
        currency: sanitizeCurrency(payload.settings?.currency ?? current.settings.currency),
        updatedAt: nowTs,
      }),
    );
  }

  const knownObIds = new Set(existingObIds);
  for (const ob of payload.obligations ?? []) {
    const id = sanitizeDocId(ob.id, `accounts/${uid}/obligations`);
    if (existingObIds.has(id)) continue;
    knownObIds.add(id);
    restored.obligations += 1;
    ops.push((b) =>
      b.set(doc(db, 'accounts', uid, 'obligations', id), {
        ownerId: uid,
        title: clampString(ob.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Obrigação') || 'Obrigação',
        provider: clampString(ob.provider, BLUEPRINT_LIMITS.PROVIDER_MAX, ''),
        category: sanitizeCategory(ob.category),
        kind: sanitizeKind(ob.kind),
        installmentAmount: clampNumber(ob.installmentAmount, 0, BLUEPRINT_LIMITS.MAX_BUDGET, 0),
        totalAmount: clampNumber(ob.totalAmount, 0, 100000000, 0),
        remainingAmount: clampNumber(ob.remainingAmount, 0, 100000000, 0),
        totalInstallments: clampInt(ob.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
        paidInstallments: clampInt(ob.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
        interestRateMonthly: clampNumber(ob.interestRateMonthly, 0, BLUEPRINT_LIMITS.MAX_INTEREST, 0),
        nextDueDate: sanitizeIsoDate(ob.nextDueDate),
        alertDaysBefore: clampInt(ob.alertDaysBefore, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
        status: sanitizeStatus(ob.status),
        notes: clampString(ob.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
        createdAt: nowTs,
        updatedAt: nowTs,
      }),
    );
  }

  const knownVehIds = new Set(existingVehIds);
  for (const veh of payload.vehicles ?? []) {
    const id = sanitizeDocId(veh.id, `accounts/${uid}/vehicles`);
    if (existingVehIds.has(id)) continue;
    knownVehIds.add(id);
    restored.vehicles += 1;
    ops.push((b) =>
      b.set(doc(db, 'accounts', uid, 'vehicles', id), {
        ownerId: uid,
        name: clampString(veh.name, 80, 'Veículo') || 'Veículo',
        plate: clampString(veh.plate, 20, ''),
        year: clampInt(veh.year, 0, 2100, 0),
        notes: clampString(veh.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
        createdAt: nowTs,
        updatedAt: nowTs,
      }),
    );
  }

  // Commit parents first so dependent payments/vehicleExpenses always satisfy parent existence rules
  for (let i = 0; i < ops.length; i += 350) {
    const batch = writeBatch(db);
    for (const fn of ops.slice(i, i + 350)) {
      fn(batch);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}`);
    }
  }

  const childOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];

  for (const pay of payload.payments ?? []) {
    const id = sanitizeDocId(pay.id, `accounts/${uid}/payments`);
    if (existingPayIds.has(id)) continue;
    const obId = typeof pay.obligationId === 'string' ? pay.obligationId : '';
    if (!knownObIds.has(obId)) continue;
    restored.payments += 1;
    childOps.push((b) =>
      b.set(doc(db, 'accounts', uid, 'payments', id), {
        ownerId: uid,
        obligationId: obId,
        obligationTitle:
          clampString(pay.obligationTitle, BLUEPRINT_LIMITS.TITLE_MAX, 'Pagamento') || 'Pagamento',
        category: sanitizeCategory(pay.category),
        amount: clampNumber(pay.amount, 0.01, 100000000, 0.01),
        paidDate: sanitizeIsoDate(pay.paidDate),
        installmentNumber: clampInt(pay.installmentNumber, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
        note: clampString(pay.note, BLUEPRINT_LIMITS.PAYMENT_NOTE_MAX, ''),
        createdAt: nowTs,
      }),
    );
  }

  for (const exp of payload.vehicleExpenses ?? []) {
    const id = sanitizeDocId(exp.id, `accounts/${uid}/vehicleExpenses`);
    if (existingExpIds.has(id)) continue;
    const vehId = typeof exp.vehicleId === 'string' ? exp.vehicleId : '';
    if (!knownVehIds.has(vehId)) continue;
    restored.vehicleExpenses += 1;
    childOps.push((b) =>
      b.set(doc(db, 'accounts', uid, 'vehicleExpenses', id), {
        ownerId: uid,
        vehicleId: vehId,
        category: sanitizeVehicleCategory(exp.category),
        title: clampString(exp.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Despesa') || 'Despesa',
        provider: clampString(exp.provider, BLUEPRINT_LIMITS.PROVIDER_MAX, ''),
        amount: clampNumber(exp.amount, 0, 100000000, 0),
        date: sanitizeIsoDate(exp.date),
        dueDate: sanitizeOptionalIsoDate(exp.dueDate),
        isPaid: Boolean(exp.isPaid),
        odometerKm: clampInt(exp.odometerKm, 0, 10000000, 0),
        downPayment: clampNumber(exp.downPayment, 0, 100000000, 0),
        totalInstallments: clampInt(exp.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
        paidInstallments: clampInt(exp.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
        notes: clampString(exp.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
        createdAt: nowTs,
        updatedAt: nowTs,
      }),
    );
  }

  for (let i = 0; i < childOps.length; i += 350) {
    const batch = writeBatch(db);
    for (const fn of childOps.slice(i, i + 350)) {
      fn(batch);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}`);
    }
  }

  const workspace = await fetchWorkspace(uid);
  return { restored, workspace };
}

// =============================================================================
// OWN ACCOUNT & SETTINGS
// =============================================================================

export async function changeOwnPassword(
  token: string,
  payload: { currentPassword: string; newPassword: string },
): Promise<{ token: string; user: AuthUser }> {
  const uid = requireCurrentUid(token);
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Sessão inválida. Volte a iniciar sessão.');
  }
  if (payload.newPassword.length < 6) {
    throw new Error('A nova palavra-passe deve ter pelo menos 6 caracteres.');
  }

  try {
    const cred = EmailAuthProvider.credential(currentUser.email, payload.currentPassword);
    await reauthenticateWithCredential(currentUser, cred);
    await updatePassword(currentUser, payload.newPassword);
  } catch (error) {
    throw translateAuthError(error);
  }

  const accSnap = await getDoc(doc(db, 'accounts', uid));
  const { user } = mapAccountDoc(uid, accSnap.data() ?? {});
  return { token: uid, user };
}

export async function saveUserPlanSettings(
  token: string,
  updates: {
    monthlyBudget: number;
    payoffStrategy: PayoffStrategy;
    defaultAlertDays: number;
    currency: CurrencyCode;
  },
): Promise<{ settings: UserPlanSettings }> {
  const uid = requireCurrentUid(token);
  const clean = {
    monthlyBudget: clampNumber(updates.monthlyBudget, 0, BLUEPRINT_LIMITS.MAX_BUDGET, 850),
    payoffStrategy: sanitizeStrategy(updates.payoffStrategy),
    defaultAlertDays: clampInt(updates.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
    currency: sanitizeCurrency(updates.currency),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'accounts', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}`);
  }

  return {
    settings: {
      ownerId: uid,
      monthlyBudget: clean.monthlyBudget,
      payoffStrategy: clean.payoffStrategy,
      defaultAlertDays: clean.defaultAlertDays,
      currency: clean.currency,
      updatedAt: new Date().toISOString(),
    },
  };
}

// =============================================================================
// OBLIGATIONS & PAYMENTS
// =============================================================================

function normalizeObligationDraft(uid: string, draft: ObligationDraftInput) {
  const title = clampString(draft.title, BLUEPRINT_LIMITS.TITLE_MAX, '');
  if (!title) {
    throw new Error('Indique um título para a obrigação.');
  }
  return {
    ownerId: uid,
    title,
    provider: clampString(draft.provider, BLUEPRINT_LIMITS.PROVIDER_MAX, ''),
    category: sanitizeCategory(draft.category),
    kind: sanitizeKind(draft.kind),
    installmentAmount: clampNumber(draft.installmentAmount, 0, BLUEPRINT_LIMITS.MAX_BUDGET, 0),
    totalAmount: clampNumber(draft.totalAmount, 0, 100000000, 0),
    remainingAmount: clampNumber(draft.remainingAmount, 0, 100000000, 0),
    totalInstallments: clampInt(draft.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    paidInstallments: clampInt(draft.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
    interestRateMonthly: clampNumber(draft.interestRateMonthly, 0, BLUEPRINT_LIMITS.MAX_INTEREST, 0),
    nextDueDate: sanitizeIsoDate(draft.nextDueDate),
    alertDaysBefore: clampInt(draft.alertDaysBefore, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
    status: sanitizeStatus(draft.status),
    notes: clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
  };
}

export async function createObligationApi(
  token: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  const uid = requireCurrentUid(token);
  const colRef = collection(db, 'accounts', uid, 'obligations');
  const newRef = doc(colRef);
  const data = normalizeObligationDraft(uid, draft);

  try {
    await setDoc(newRef, {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${uid}/obligations/${newRef.id}`);
  }

  return {
    obligation: {
      id: newRef.id,
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function updateObligationApi(
  token: string,
  id: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  const uid = requireCurrentUid(token);
  const ref = doc(db, 'accounts', uid, 'obligations', id);
  const data = normalizeObligationDraft(uid, draft);
  const { ownerId: _ownerId, ...mutableFields } = data;

  try {
    await updateDoc(ref, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}/obligations/${id}`);
  }

  return {
    obligation: {
      id,
      ...data,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function deleteObligationApi(token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireCurrentUid(token);
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'obligations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `accounts/${uid}/obligations/${id}`);
  }
  return { ok: true };
}

export async function payObligationApi(
  token: string,
  id: string,
  options: {
    amount: number;
    paidDate: string;
    note: string;
    advanceDueDate: boolean;
    installmentsCount?: number;
  },
): Promise<{ obligation: Obligation; payment: PaymentRecord }> {
  const uid = requireCurrentUid(token);
  const obRef = doc(db, 'accounts', uid, 'obligations', id);

  let obSnap;
  try {
    obSnap = await getDoc(obRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${uid}/obligations/${id}`);
  }

  if (!obSnap.exists()) {
    throw new Error('Obrigação não encontrada.');
  }

  const ob = mapObligationDoc(id, obSnap.data());
  const payAmount = clampNumber(options.amount, 0.01, 100000000, 0.01);
  const paidDate = sanitizeIsoDate(options.paidDate);
  const note = clampString(options.note, BLUEPRINT_LIMITS.PAYMENT_NOTE_MAX, '');
  const count = clampInt(options.installmentsCount ?? 1, 1, 60, 1);

  let nextRemaining = ob.remainingAmount;
  let nextPaidInstallments = ob.paidInstallments;
  let nextStatus: ObligationStatus = ob.status;
  let nextDueDate = ob.nextDueDate;

  if (ob.kind === 'recurring') {
    nextPaidInstallments = Math.min(BLUEPRINT_LIMITS.MAX_INSTALLMENTS, ob.paidInstallments + count);
    if (options.advanceDueDate) {
      nextDueDate = addMonthsISO(ob.nextDueDate, count);
    }
  } else {
    nextRemaining = Math.max(0, Math.round((ob.remainingAmount - payAmount) * 100) / 100);
    if (ob.kind === 'installment' && ob.totalInstallments > 0) {
      nextPaidInstallments = Math.min(ob.totalInstallments, ob.paidInstallments + count);
      if (nextRemaining <= 0.01 || nextPaidInstallments >= ob.totalInstallments) {
        nextRemaining = 0;
        nextPaidInstallments = ob.totalInstallments;
        nextStatus = 'paid_off';
      } else if (options.advanceDueDate) {
        nextDueDate = addMonthsISO(ob.nextDueDate, count);
      }
    } else {
      nextPaidInstallments = Math.min(BLUEPRINT_LIMITS.MAX_INSTALLMENTS, ob.paidInstallments + count);
      if (nextRemaining <= 0.01) {
        nextRemaining = 0;
        nextStatus = 'paid_off';
      } else if (options.advanceDueDate) {
        nextDueDate = addMonthsISO(ob.nextDueDate, count);
      }
    }
  }

  const payRef = doc(collection(db, 'accounts', uid, 'payments'));
  const installmentNumber =
    ob.kind === 'installment' || ob.kind === 'recurring' ? nextPaidInstallments : 0;

  const batch = writeBatch(db);
  batch.update(obRef, {
    remainingAmount: nextRemaining,
    paidInstallments: nextPaidInstallments,
    nextDueDate,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  batch.set(payRef, {
    ownerId: uid,
    obligationId: id,
    obligationTitle: ob.title,
    category: ob.category,
    amount: payAmount,
    paidDate,
    installmentNumber,
    note,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}/obligations/${id}`);
  }

  return {
    obligation: {
      ...ob,
      remainingAmount: nextRemaining,
      paidInstallments: nextPaidInstallments,
      nextDueDate,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    },
    payment: {
      id: payRef.id,
      ownerId: uid,
      obligationId: id,
      obligationTitle: ob.title,
      category: ob.category,
      amount: payAmount,
      paidDate,
      installmentNumber,
      note,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function seedSamplesApi(token: string): Promise<{ obligations: Obligation[] }> {
  const uid = requireCurrentUid(token);
  const samples = buildSampleObligations(uid);
  const batch = writeBatch(db);
  const created: Obligation[] = [];
  const nowIso = new Date().toISOString();

  for (const sample of samples) {
    const ref = doc(collection(db, 'accounts', uid, 'obligations'));
    batch.set(ref, {
      ...sample,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    created.push({
      id: ref.id,
      ...sample,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${uid}/obligations`);
  }

  return { obligations: created };
}

export async function deletePaymentApi(token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireCurrentUid(token);
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'payments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `accounts/${uid}/payments/${id}`);
  }
  return { ok: true };
}

// =============================================================================
// VEHICLES & VEHICLE EXPENSES
// =============================================================================

export async function createVehicleApi(
  token: string,
  draft: VehicleDraftInput,
): Promise<{ vehicle: Vehicle }> {
  const uid = requireCurrentUid(token);
  const name = clampString(draft.name, 80, '');
  if (!name) throw new Error('Indique o nome do veículo.');

  const ref = doc(collection(db, 'accounts', uid, 'vehicles'));
  const data = {
    ownerId: uid,
    name,
    plate: clampString(draft.plate, 20, ''),
    year: clampInt(draft.year, 0, 2100, 0),
    notes: clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
  };

  try {
    await setDoc(ref, {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${uid}/vehicles/${ref.id}`);
  }

  return {
    vehicle: {
      id: ref.id,
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function updateVehicleApi(
  token: string,
  id: string,
  draft: VehicleDraftInput,
): Promise<{ vehicle: Vehicle }> {
  const uid = requireCurrentUid(token);
  const name = clampString(draft.name, 80, '');
  if (!name) throw new Error('Indique o nome do veículo.');

  const data = {
    name,
    plate: clampString(draft.plate, 20, ''),
    year: clampInt(draft.year, 0, 2100, 0),
    notes: clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
  };

  try {
    await updateDoc(doc(db, 'accounts', uid, 'vehicles', id), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}/vehicles/${id}`);
  }

  return {
    vehicle: {
      id,
      ownerId: uid,
      ...data,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function deleteVehicleApi(token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireCurrentUid(token);
  try {
    const expSnap = await getDocs(
      query(
        collection(db, 'accounts', uid, 'vehicleExpenses'),
        where('ownerId', '==', uid),
        limit(500),
      ),
    );
    const batch = writeBatch(db);
    for (const d of expSnap.docs) {
      if (d.data().vehicleId === id) {
        batch.delete(d.ref);
      }
    }
    batch.delete(doc(db, 'accounts', uid, 'vehicles', id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `accounts/${uid}/vehicles/${id}`);
  }
  return { ok: true };
}

function normalizeVehicleExpenseDraft(uid: string, draft: VehicleExpenseDraftInput) {
  const title = clampString(draft.title, BLUEPRINT_LIMITS.TITLE_MAX, '');
  if (!title) throw new Error('Indique uma descrição para a despesa.');
  if (!draft.vehicleId) throw new Error('Selecione o veículo.');

  const totalInstallments = clampInt(draft.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0);
  const paidInstallments = Math.min(
    totalInstallments > 0 ? totalInstallments : BLUEPRINT_LIMITS.MAX_INSTALLMENTS,
    clampInt(draft.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS, 0),
  );
  const isPaid =
    draft.category === 'installment' && totalInstallments > 0
      ? paidInstallments >= totalInstallments
      : Boolean(draft.isPaid);

  return {
    ownerId: uid,
    vehicleId: draft.vehicleId,
    category: sanitizeVehicleCategory(draft.category),
    title,
    provider: clampString(draft.provider, BLUEPRINT_LIMITS.PROVIDER_MAX, ''),
    amount: clampNumber(draft.amount, 0, 100000000, 0),
    date: sanitizeIsoDate(draft.date),
    dueDate: sanitizeOptionalIsoDate(draft.dueDate),
    isPaid,
    odometerKm: clampInt(draft.odometerKm, 0, 10000000, 0),
    downPayment: clampNumber(draft.downPayment, 0, 100000000, 0),
    totalInstallments,
    paidInstallments,
    notes: clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX, ''),
  };
}

export async function createVehicleExpenseApi(
  token: string,
  draft: VehicleExpenseDraftInput,
): Promise<{ expense: VehicleExpense }> {
  const uid = requireCurrentUid(token);
  const ref = doc(collection(db, 'accounts', uid, 'vehicleExpenses'));
  const data = normalizeVehicleExpenseDraft(uid, draft);

  try {
    await setDoc(ref, {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${uid}/vehicleExpenses/${ref.id}`);
  }

  return {
    expense: {
      id: ref.id,
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function updateVehicleExpenseApi(
  token: string,
  id: string,
  draft: VehicleExpenseDraftInput,
): Promise<{ expense: VehicleExpense }> {
  const uid = requireCurrentUid(token);
  const data = normalizeVehicleExpenseDraft(uid, draft);
  const { ownerId: _ownerId, ...mutableFields } = data;

  try {
    await updateDoc(doc(db, 'accounts', uid, 'vehicleExpenses', id), {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}/vehicleExpenses/${id}`);
  }

  return {
    expense: {
      id,
      ...data,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function toggleVehicleExpensePaidApi(
  token: string,
  id: string,
  isPaid?: boolean,
): Promise<{ expense: VehicleExpense }> {
  const uid = requireCurrentUid(token);
  const ref = doc(db, 'accounts', uid, 'vehicleExpenses', id);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${uid}/vehicleExpenses/${id}`);
  }
  if (!snap.exists()) throw new Error('Despesa de veículo não encontrada.');

  const current = mapVehicleExpenseDoc(id, snap.data());
  const nextIsPaid = typeof isPaid === 'boolean' ? isPaid : !current.isPaid;

  try {
    await updateDoc(ref, {
      isPaid: nextIsPaid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}/vehicleExpenses/${id}`);
  }

  return {
    expense: {
      ...current,
      isPaid: nextIsPaid,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function payVehicleExpenseInstallmentApi(
  token: string,
  id: string,
  options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
): Promise<{ expense: VehicleExpense }> {
  const uid = requireCurrentUid(token);
  const ref = doc(db, 'accounts', uid, 'vehicleExpenses', id);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${uid}/vehicleExpenses/${id}`);
  }
  if (!snap.exists()) throw new Error('Despesa de veículo não encontrada.');

  const current = mapVehicleExpenseDoc(id, snap.data());
  const delta = clampInt(options.count ?? 1, 1, 60, 1);
  const maxInst =
    current.totalInstallments > 0 ? current.totalInstallments : BLUEPRINT_LIMITS.MAX_INSTALLMENTS;

  let nextPaid = current.paidInstallments;
  let nextDueDate = current.dueDate;

  if (options.revert) {
    nextPaid = Math.max(0, current.paidInstallments - delta);
    if (options.advanceDueDate && current.dueDate) {
      nextDueDate = addMonthsISO(current.dueDate, -delta);
    }
  } else {
    nextPaid = Math.min(maxInst, current.paidInstallments + delta);
    if (options.advanceDueDate && current.dueDate) {
      nextDueDate = addMonthsISO(current.dueDate, delta);
    }
  }

  const nextIsPaid = current.totalInstallments > 0 ? nextPaid >= current.totalInstallments : current.isPaid;

  try {
    await updateDoc(ref, {
      paidInstallments: nextPaid,
      dueDate: nextDueDate,
      isPaid: nextIsPaid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}/vehicleExpenses/${id}`);
  }

  return {
    expense: {
      ...current,
      paidInstallments: nextPaid,
      dueDate: nextDueDate,
      isPaid: nextIsPaid,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function deleteVehicleExpenseApi(token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireCurrentUid(token);
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'vehicleExpenses', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `accounts/${uid}/vehicleExpenses/${id}`);
  }
  return { ok: true };
}

// =============================================================================
// ADMIN API (Direct Firestore RBAC + Secondary Firebase App for New Users)
// =============================================================================

export async function fetchAdminUsersApi(token: string): Promise<{ users: AuthUser[] }> {
  requireCurrentUid(token);
  try {
    const snap = await getDocs(query(collection(db, 'accounts'), limit(200)));
    const users = snap.docs
      .map((d) => mapAccountDoc(d.id, d.data()).user)
      .sort((a, b) => a.username.localeCompare(b.username));
    return { users };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'accounts');
  }
}

export async function createAdminUserApi(
  token: string,
  payload: {
    username: string;
    displayName: string;
    password: string;
    role: UserRole;
    isActive: boolean;
  },
): Promise<{ user: AuthUser }> {
  const adminUid = requireCurrentUid(token);
  const cleanUsername = payload.username.trim();
  const cleanUsernameLower = cleanUsername.toLowerCase();
  const syntheticEmail = usernameToSyntheticEmail(cleanUsername);
  const displayName =
    clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, '') || cleanUsername;

  if (payload.password.length < 6) {
    throw new Error('A palavra-passe inicial deve ter pelo menos 6 caracteres.');
  }

  // Create Firebase Auth user via secondary app so Admin stays signed in
  const secondaryAuth = getSecondaryAuth();
  let newUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      syntheticEmail,
      payload.password,
    );
    newUid = cred.user.uid;
    await signOut(secondaryAuth);
  } catch (error) {
    await signOut(secondaryAuth).catch(() => {});
    throw translateAuthError(error);
  }

  // Read global defaults for new account settings
  let appCfg = DEFAULT_APP_CONFIG;
  try {
    const cfgSnap = await getDoc(doc(db, 'appSettings', 'global'));
    if (cfgSnap.exists()) {
      appCfg = mapAppConfigDoc(cfgSnap.data());
    }
  } catch {
    // Fallback to DEFAULT_APP_CONFIG
  }

  const nowTs = serverTimestamp();
  const batch = writeBatch(db);
  batch.set(doc(db, 'accounts', newUid), {
    ownerId: newUid,
    username: cleanUsername,
    usernameLower: cleanUsernameLower,
    displayName,
    role: payload.role === 'admin' ? 'admin' : 'user',
    isActive: Boolean(payload.isActive),
    monthlyBudget: appCfg.defaultMonthlyBudget,
    payoffStrategy: appCfg.defaultPayoffStrategy,
    defaultAlertDays: appCfg.defaultAlertDays,
    currency: appCfg.defaultCurrency,
    createdAt: nowTs,
    updatedAt: nowTs,
  });

  if (payload.role === 'admin') {
    batch.set(doc(db, 'appAdmins', newUid), {
      uid: newUid,
      grantedBy: adminUid,
      createdAt: nowTs,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${newUid}`);
  }

  return {
    user: {
      id: newUid,
      username: cleanUsername,
      displayName,
      role: payload.role === 'admin' ? 'admin' : 'user',
      isActive: Boolean(payload.isActive),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function updateAdminUserApi(
  token: string,
  targetId: string,
  payload: {
    username?: string;
    displayName?: string;
    password?: string;
    role?: UserRole;
    isActive?: boolean;
  },
): Promise<{ user: AuthUser }> {
  const adminUid = requireCurrentUid(token);
  const accRef = doc(db, 'accounts', targetId);

  let snap;
  try {
    snap = await getDoc(accRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${targetId}`);
  }
  if (!snap.exists()) {
    throw new Error('Utilizador não encontrado.');
  }

  const existing = mapAccountDoc(targetId, snap.data()).user;
  const nextRole: UserRole = payload.role ?? existing.role;
  const nextActive: boolean =
    typeof payload.isActive === 'boolean' ? payload.isActive : existing.isActive;
  const nextDisplayName =
    payload.displayName !== undefined
      ? clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, existing.displayName) ||
        existing.displayName
      : existing.displayName;

  if (targetId === adminUid && (nextRole !== 'admin' || !nextActive)) {
    throw new Error('Não pode desativar ou remover privilégios da sua própria conta.');
  }

  const batch = writeBatch(db);
  batch.update(accRef, {
    displayName: nextDisplayName,
    role: nextRole,
    isActive: nextActive,
    updatedAt: serverTimestamp(),
  });

  if (nextRole !== existing.role) {
    const adminRef = doc(db, 'appAdmins', targetId);
    if (nextRole === 'admin') {
      batch.set(adminRef, {
        uid: targetId,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accounts/${targetId}`);
  }

  return {
    user: {
      ...existing,
      displayName: nextDisplayName,
      role: nextRole,
      isActive: nextActive,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function deleteAdminUserApi(token: string, targetId: string): Promise<{ ok: boolean }> {
  const adminUid = requireCurrentUid(token);
  if (targetId === adminUid) {
    throw new Error('Não pode remover a sua própria conta de administrador.');
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, 'accounts', targetId));
  batch.delete(doc(db, 'appAdmins', targetId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `accounts/${targetId}`);
  }
  return { ok: true };
}

export async function updateAdminCredentialsApi(
  token: string,
  payload: {
    currentPassword: string;
    newUsername: string;
    newPassword?: string;
    displayName?: string;
  },
): Promise<{ token: string; user: AuthUser }> {
  const uid = requireCurrentUid(token);
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Sessão inválida. Volte a iniciar sessão.');
  }

  if (payload.newPassword && payload.newPassword.length < 6) {
    throw new Error('A nova palavra-passe deve ter pelo menos 6 caracteres.');
  }

  try {
    const cred = EmailAuthProvider.credential(currentUser.email, payload.currentPassword);
    await reauthenticateWithCredential(currentUser, cred);
    if (payload.newPassword) {
      await updatePassword(currentUser, payload.newPassword);
    }
  } catch (error) {
    throw translateAuthError(error);
  }

  const accRef = doc(db, 'accounts', uid);
  const accSnap = await getDoc(accRef);
  const existing = mapAccountDoc(uid, accSnap.data() ?? {}).user;
  const nextDisplayName =
    clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, existing.displayName) ||
    existing.displayName;

  if (nextDisplayName !== existing.displayName) {
    try {
      await updateDoc(accRef, {
        displayName: nextDisplayName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `accounts/${uid}`);
    }
  }

  return {
    token: uid,
    user: {
      ...existing,
      displayName: nextDisplayName,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function updateAppConfigApi(
  token: string,
  config: AppConfig,
): Promise<{ appConfig: AppConfig }> {
  const adminUid = requireCurrentUid(token);
  const cleanCategories = config.enabledCategories.filter((c) =>
    ['cards', 'gym', 'telecom', 'financing', 'other'].includes(c),
  );
  const normalized: Omit<AppConfig, 'updatedAt'> = {
    appName:
      clampString(config.appName, BLUEPRINT_LIMITS.APP_NAME_MAX, DEFAULT_APP_CONFIG.appName) ||
      DEFAULT_APP_CONFIG.appName,
    appSubtitle: clampString(config.appSubtitle, BLUEPRINT_LIMITS.APP_SUBTITLE_MAX, ''),
    environmentTheme: sanitizeTheme(config.environmentTheme),
    defaultCurrency: sanitizeCurrency(config.defaultCurrency),
    defaultAlertDays: clampInt(config.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS, 5),
    defaultPayoffStrategy: sanitizeStrategy(config.defaultPayoffStrategy),
    defaultMonthlyBudget: clampNumber(
      config.defaultMonthlyBudget,
      0,
      BLUEPRINT_LIMITS.MAX_BUDGET,
      850,
    ),
    allowSampleDataButton: Boolean(config.allowSampleDataButton),
    enabledCategories:
      cleanCategories.length > 0 ? cleanCategories : DEFAULT_APP_CONFIG.enabledCategories,
    maintenanceNotice: clampString(config.maintenanceNotice, BLUEPRINT_LIMITS.NOTICE_MAX, ''),
    updatedBy: adminUid,
  };

  const nowTs = serverTimestamp();
  const batch = writeBatch(db);
  batch.set(doc(db, 'appSettings', 'global'), {
    ...normalized,
    updatedAt: nowTs,
  });
  batch.update(doc(db, 'appMeta', 'setup'), {
    appName: normalized.appName,
    appSubtitle: normalized.appSubtitle,
    environmentTheme: normalized.environmentTheme,
    updatedAt: nowTs,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'appSettings/global');
  }

  return {
    appConfig: {
      ...normalized,
      updatedAt: new Date().toISOString(),
    },
  };
}
