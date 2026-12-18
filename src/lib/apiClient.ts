import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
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
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  CONTRACT_PERIOD_META,
  DEFAULT_APP_CONFIG,
  type AppConfig,
  type AuthUser,
  type ContractPeriod,
  type CurrencyCode,
  type EnvironmentTheme,
  type Obligation,
  type ObligationCategory,
  type ObligationKind,
  type ObligationStatus,
  type PaymentRecord,
  type PayoffStrategy,
  type Property,
  type PropertyExpense,
  type PropertyExpenseCategory,
  type PropertyType,
  type UserPlanSettings,
  type UserRole,
  type Vehicle,
  type VehicleExpense,
  type VehicleExpenseCategory,
} from '../types/finance';
import {
  auth,
  db,
  FIREBASE_PROJECT_ID,
  getSecondaryAuth,
  handleFirestoreError,
  OperationType,
} from './firebase';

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
  properties: Property[];
  propertyExpenses: PropertyExpense[];
}

export interface WorkspaceRestorePayload {
  settings?: Partial<UserPlanSettings>;
  obligations?: Partial<Obligation>[];
  payments?: Partial<PaymentRecord>[];
  vehicles?: Partial<Vehicle>[];
  vehicleExpenses?: Partial<VehicleExpense>[];
  properties?: Partial<Property>[];
  propertyExpenses?: Partial<PropertyExpense>[];
  overwriteSettings?: boolean;
  mergeNewer?: boolean;
}

export interface WorkspaceRestoreResponse {
  restored: {
    obligations: number;
    payments: number;
    vehicles: number;
    vehicleExpenses: number;
    properties: number;
    propertyExpenses: number;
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

export interface PropertyDraftInput {
  name: string;
  address: string;
  propertyType: PropertyType;
  notes: string;
}

export interface PropertyExpenseDraftInput {
  propertyId: string;
  category: PropertyExpenseCategory;
  title: string;
  provider: string;
  amount: number;
  date: string;
  dueDate: string;
  isPaid: boolean;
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
  downPayment?: number;
  totalAmount: number;
  remainingAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  interestRateMonthly: number;
  startDate?: string;
  nextDueDate: string;
  contractPeriod?: ContractPeriod;
  contractEndDate?: string;
  autoRenew?: boolean;
  alertDaysBefore: number;
  status: ObligationStatus;
  notes: string;
}

const USERNAME_RE = /^[a-zA-Z0-9_.-]{2,40}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const EMAIL_DOMAIN = 'gestaopessoal.app';

let authMutationDepth = 0;

export function isAuthMutationInProgress(): boolean {
  return authMutationDepth > 0;
}

const VALID_CATEGORIES: ObligationCategory[] = ['cards', 'gym', 'telecom', 'financing', 'other'];
const VALID_KINDS: ObligationKind[] = ['installment', 'card_debt', 'recurring'];
const VALID_CONTRACT_PERIODS: ContractPeriod[] = ['monthly', 'quarterly', 'semiannual', 'annual'];
const VALID_STATUSES: ObligationStatus[] = ['active', 'paid_off', 'paused'];
const VALID_STRATEGIES: PayoffStrategy[] = ['avalanche', 'snowball', 'due_date'];
const VALID_CURRENCIES: CurrencyCode[] = ['EUR', 'BRL', 'USD'];
const VALID_THEMES: EnvironmentTheme[] = ['classic', 'executive'];
const VALID_VEHICLE_CATEGORIES: VehicleExpenseCategory[] = [
  'iuc',
  'inspection',
  'insurance',
  'installment',
  'workshop',
  'fuel',
  'tolls',
  'other',
];
const VALID_PROPERTY_TYPES: PropertyType[] = ['own', 'rented', 'other'];
const VALID_PROPERTY_CATEGORIES: PropertyExpenseCategory[] = [
  'rent',
  'mortgage',
  'condo',
  'water',
  'electricity',
  'gas',
  'telecom',
  'internet',
  'maintenance',
  'other',
];

function createDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`.slice(0, 128);
}

function normalizeSafeId(candidate: unknown, prefix: string): string {
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (SAFE_ID_RE.test(trimmed)) return trimmed;
  }
  return createDocId(prefix);
}

export function normalizeUsername(raw: string): string {
  return raw.trim();
}

function usernameToSyntheticEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${EMAIL_DOMAIN}`;
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function clampNumber(val: unknown, min: number, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDateString(val: unknown, fallback: string): string {
  if (typeof val === 'string' && BLUEPRINT_LIMITS.DATE_PATTERN.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function normalizeOptionalDateString(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  return BLUEPRINT_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : '';
}

function addMonthsISO(baseISO: string, monthsToAdd: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const first = new Date(y, m - 1 + monthsToAdd, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const clamped = Math.min(d, lastDay);
  const res = new Date(first.getFullYear(), first.getMonth(), clamped);
  return `${res.getFullYear()}-${String(res.getMonth() + 1).padStart(2, '0')}-${String(res.getDate()).padStart(2, '0')}`;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapFirebaseAuthError(error: unknown, context: 'login' | 'signup' | 'password'): Error {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';

  if (code === 'auth/operation-not-allowed') {
    return new Error(
      `AUTH_EMAIL_PASSWORD_DISABLED: Ative o método "Email/Password" na Consola Firebase do projeto "${FIREBASE_PROJECT_ID}".`,
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('Já existe uma conta registada com este nome de utilizador.');
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email'
  ) {
    if (context === 'password') {
      return new Error('Palavra-passe atual incorreta.');
    }
    return new Error('Utilizador ou palavra-passe incorretos.');
  }
  if (code === 'auth/weak-password') {
    return new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
  }
  if (code === 'auth/too-many-requests') {
    return new Error('Demasiadas tentativas seguidas. Aguarde alguns minutos e tente novamente.');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Sem ligação à internet para contactar o servidor da base de dados.');
  }
  if (code === 'auth/requires-recent-login') {
    return new Error('Por segurança, termine sessão e volte a entrar antes de alterar a palavra-passe.');
  }
  if (error instanceof Error) {
    return error;
  }
  return new Error('Erro inesperado na autenticação.');
}

function requireActiveUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sessão expirada. Inicie sessão novamente.');
  }
  return uid;
}

function docToAccountData(id: string, data: DocumentData): {
  user: AuthUser;
  settings: UserPlanSettings;
} {
  const user: AuthUser = {
    id,
    username: String(data.username ?? 'utilizador'),
    displayName: String(data.displayName ?? data.username ?? 'Utilizador'),
    role: data.role === 'admin' ? 'admin' : 'user',
    isActive: data.isActive !== false,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };

  const settings: UserPlanSettings = {
    ownerId: id,
    monthlyBudget: Number(data.monthlyBudget ?? DEFAULT_APP_CONFIG.defaultMonthlyBudget),
    payoffStrategy: VALID_STRATEGIES.includes(data.payoffStrategy)
      ? data.payoffStrategy
      : DEFAULT_APP_CONFIG.defaultPayoffStrategy,
    defaultAlertDays: Number(data.defaultAlertDays ?? DEFAULT_APP_CONFIG.defaultAlertDays),
    currency: VALID_CURRENCIES.includes(data.currency)
      ? data.currency
      : DEFAULT_APP_CONFIG.defaultCurrency,
    updatedAt: timestampToIso(data.updatedAt),
  };

  return { user, settings };
}

function docToAppConfig(data?: DocumentData): AppConfig {
  if (!data) return DEFAULT_APP_CONFIG;
  const rawCats = Array.isArray(data.enabledCategories)
    ? data.enabledCategories.filter((c): c is ObligationCategory => VALID_CATEGORIES.includes(c))
    : DEFAULT_APP_CONFIG.enabledCategories;

  return {
    appName: clampString(data.appName, BLUEPRINT_LIMITS.APP_NAME_MAX) || DEFAULT_APP_CONFIG.appName,
    appSubtitle: clampString(data.appSubtitle, BLUEPRINT_LIMITS.APP_SUBTITLE_MAX),
    environmentTheme: VALID_THEMES.includes(data.environmentTheme)
      ? data.environmentTheme
      : DEFAULT_APP_CONFIG.environmentTheme,
    defaultCurrency: VALID_CURRENCIES.includes(data.defaultCurrency)
      ? data.defaultCurrency
      : DEFAULT_APP_CONFIG.defaultCurrency,
    defaultAlertDays: clampNumber(data.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS),
    defaultPayoffStrategy: VALID_STRATEGIES.includes(data.defaultPayoffStrategy)
      ? data.defaultPayoffStrategy
      : DEFAULT_APP_CONFIG.defaultPayoffStrategy,
    defaultMonthlyBudget: clampNumber(data.defaultMonthlyBudget, 0, BLUEPRINT_LIMITS.MAX_BUDGET),
    allowSampleDataButton: data.allowSampleDataButton !== false,
    enabledCategories: rawCats.length > 0 ? rawCats : DEFAULT_APP_CONFIG.enabledCategories,
    maintenanceNotice: clampString(data.maintenanceNotice, BLUEPRINT_LIMITS.NOTICE_MAX),
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
    updatedAt: data.updatedAt ? timestampToIso(data.updatedAt) : undefined,
  };
}

function docToObligation(id: string, data: DocumentData): Obligation {
  const kind: ObligationKind = VALID_KINDS.includes(data.kind) ? data.kind : 'installment';
  const installmentAmount = Number(data.installmentAmount ?? 0);
  const contractPeriod: ContractPeriod = VALID_CONTRACT_PERIODS.includes(data.contractPeriod)
    ? data.contractPeriod
    : 'monthly';
  const rawTotalAmount = Number(data.totalAmount ?? 0);
  const totalAmount =
    kind === 'recurring' && rawTotalAmount <= 0
      ? roundMoney(installmentAmount * (CONTRACT_PERIOD_META[contractPeriod]?.months ?? 1))
      : rawTotalAmount;

  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    title: String(data.title ?? ''),
    provider: String(data.provider ?? ''),
    category: VALID_CATEGORIES.includes(data.category) ? data.category : 'other',
    kind,
    installmentAmount,
    downPayment: Number(data.downPayment ?? 0),
    totalAmount,
    remainingAmount: Number(data.remainingAmount ?? 0),
    totalInstallments: Number(data.totalInstallments ?? 0),
    paidInstallments: Number(data.paidInstallments ?? 0),
    interestRateMonthly: Number(data.interestRateMonthly ?? 0),
    startDate: normalizeOptionalDateString(data.startDate),
    nextDueDate: normalizeDateString(data.nextDueDate, todayISO()),
    contractPeriod,
    contractEndDate: normalizeOptionalDateString(data.contractEndDate),
    autoRenew: typeof data.autoRenew === 'boolean' ? data.autoRenew : true,
    alertDaysBefore: Number(data.alertDaysBefore ?? 5),
    status: VALID_STATUSES.includes(data.status) ? data.status : 'active',
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToPayment(id: string, data: DocumentData): PaymentRecord {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    obligationId: String(data.obligationId ?? ''),
    obligationTitle: String(data.obligationTitle ?? ''),
    category: VALID_CATEGORIES.includes(data.category) ? data.category : 'other',
    amount: Number(data.amount ?? 0),
    paidDate: normalizeDateString(data.paidDate, todayISO()),
    installmentNumber: Number(data.installmentNumber ?? 0),
    note: String(data.note ?? ''),
    createdAt: timestampToIso(data.createdAt),
  };
}

function docToVehicle(id: string, data: DocumentData): Vehicle {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    name: String(data.name ?? ''),
    plate: String(data.plate ?? ''),
    year: Number(data.year ?? 0),
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToVehicleExpense(id: string, data: DocumentData): VehicleExpense {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    vehicleId: String(data.vehicleId ?? ''),
    category: VALID_VEHICLE_CATEGORIES.includes(data.category) ? data.category : 'other',
    title: String(data.title ?? ''),
    provider: String(data.provider ?? ''),
    amount: Number(data.amount ?? 0),
    date: normalizeDateString(data.date, todayISO()),
    dueDate: normalizeOptionalDateString(data.dueDate),
    isPaid: Boolean(data.isPaid),
    odometerKm: Number(data.odometerKm ?? 0),
    downPayment: Number(data.downPayment ?? 0),
    totalInstallments: Number(data.totalInstallments ?? 0),
    paidInstallments: Number(data.paidInstallments ?? 0),
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToProperty(id: string, data: DocumentData): Property {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    name: String(data.name ?? ''),
    address: String(data.address ?? ''),
    propertyType: VALID_PROPERTY_TYPES.includes(data.propertyType) ? data.propertyType : 'own',
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToPropertyExpense(id: string, data: DocumentData): PropertyExpense {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    propertyId: String(data.propertyId ?? ''),
    category: VALID_PROPERTY_CATEGORIES.includes(data.category) ? data.category : 'other',
    title: String(data.title ?? ''),
    provider: String(data.provider ?? ''),
    amount: Number(data.amount ?? 0),
    date: normalizeDateString(data.date, todayISO()),
    dueDate: normalizeOptionalDateString(data.dueDate),
    isPaid: Boolean(data.isPaid),
    downPayment: Number(data.downPayment ?? 0),
    totalInstallments: Number(data.totalInstallments ?? 0),
    paidInstallments: Number(data.paidInstallments ?? 0),
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function sanitizeObligationDraft(ownerId: string, draft: Partial<ObligationDraftInput>) {
  const title = clampString(draft.title, BLUEPRINT_LIMITS.TITLE_MAX) || 'Compromisso';
  const provider = clampString(draft.provider, BLUEPRINT_LIMITS.PROVIDER_MAX);
  const category = VALID_CATEGORIES.includes(draft.category as ObligationCategory)
    ? (draft.category as ObligationCategory)
    : 'other';
  const kind = VALID_KINDS.includes(draft.kind as ObligationKind)
    ? (draft.kind as ObligationKind)
    : 'installment';

  const installmentAmount = roundMoney(clampNumber(draft.installmentAmount, 0.01, BLUEPRINT_LIMITS.MAX_BUDGET));
  const downPayment =
    kind === 'installment'
      ? roundMoney(clampNumber(draft.downPayment, 0, 100_000_000))
      : 0;
  const contractPeriod: ContractPeriod =
    kind === 'recurring' && VALID_CONTRACT_PERIODS.includes(draft.contractPeriod as ContractPeriod)
      ? (draft.contractPeriod as ContractPeriod)
      : 'monthly';
  const periodMonths = CONTRACT_PERIOD_META[contractPeriod]?.months ?? 1;
  const totalAmount =
    kind === 'recurring'
      ? roundMoney(installmentAmount * periodMonths)
      : roundMoney(clampNumber(draft.totalAmount, 0, 100_000_000));
  const remainingAmount =
    kind === 'recurring'
      ? 0
      : roundMoney(clampNumber(draft.remainingAmount, 0, 100_000_000));

  const totalInstallments =
    kind === 'installment'
      ? Math.round(clampNumber(draft.totalInstallments, 1, BLUEPRINT_LIMITS.MAX_INSTALLMENTS))
      : 0;
  const paidInstallments =
    kind === 'installment'
      ? Math.min(
          totalInstallments,
          Math.round(clampNumber(draft.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS)),
        )
      : Math.round(clampNumber(draft.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS));

  const interestRateMonthly = roundMoney(
    clampNumber(draft.interestRateMonthly, 0, BLUEPRINT_LIMITS.MAX_INTEREST),
  );
  const startDate = normalizeOptionalDateString(draft.startDate);
  const nextDueDate = normalizeDateString(draft.nextDueDate, todayISO());
  const contractEndDate =
    kind === 'recurring' ? normalizeOptionalDateString(draft.contractEndDate) : '';
  const autoRenew = kind === 'recurring' ? draft.autoRenew !== false : false;
  const alertDaysBefore = Math.round(
    clampNumber(draft.alertDaysBefore, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS),
  );
  let status: ObligationStatus = VALID_STATUSES.includes(draft.status as ObligationStatus)
    ? (draft.status as ObligationStatus)
    : 'active';

  if (kind !== 'recurring' && remainingAmount <= 0) {
    status = 'paid_off';
  }

  const notes = clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX);

  return {
    ownerId,
    title,
    provider,
    category,
    kind,
    installmentAmount,
    downPayment,
    totalAmount,
    remainingAmount,
    totalInstallments,
    paidInstallments,
    interestRateMonthly,
    startDate,
    nextDueDate,
    contractPeriod,
    contractEndDate,
    autoRenew,
    alertDaysBefore,
    status,
    notes,
  };
}

function sanitizeVehicleDraft(ownerId: string, draft: Partial<VehicleDraftInput>) {
  const name = clampString(draft.name, 80) || 'Veículo';
  const plate = clampString(draft.plate, 20).toUpperCase();
  const rawYear = Math.round(Number(draft.year ?? 0));
  const year = rawYear >= 1950 && rawYear <= 2100 ? rawYear : 0;
  const notes = clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX);
  return { ownerId, name, plate, year, notes };
}

function sanitizeVehicleExpenseDraft(ownerId: string, draft: Partial<VehicleExpenseDraftInput>) {
  const vehicleId = clampString(draft.vehicleId, 128);
  if (!SAFE_ID_RE.test(vehicleId)) {
    throw new Error('Selecione um veículo válido.');
  }
  const category = VALID_VEHICLE_CATEGORIES.includes(draft.category as VehicleExpenseCategory)
    ? (draft.category as VehicleExpenseCategory)
    : 'other';
  const title = clampString(draft.title, BLUEPRINT_LIMITS.TITLE_MAX) || 'Despesa';
  const provider = clampString(draft.provider, BLUEPRINT_LIMITS.PROVIDER_MAX);
  const amount = roundMoney(clampNumber(draft.amount, 0.01, BLUEPRINT_LIMITS.MAX_BUDGET));
  const date = normalizeDateString(draft.date, todayISO());
  const dueDate = normalizeOptionalDateString(draft.dueDate);
  const odometerKm = Math.round(clampNumber(draft.odometerKm, 0, 5_000_000));
  const downPayment =
    category === 'installment' ? roundMoney(clampNumber(draft.downPayment, 0, 100_000_000)) : 0;
  const totalInstallments =
    category === 'installment'
      ? Math.round(clampNumber(draft.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS))
      : 0;
  const paidInstallments =
    category === 'installment'
      ? Math.min(
          totalInstallments > 0 ? totalInstallments : BLUEPRINT_LIMITS.MAX_INSTALLMENTS,
          Math.round(clampNumber(draft.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS)),
        )
      : 0;
  const isPaid =
    category === 'installment' && totalInstallments > 0
      ? paidInstallments >= totalInstallments
      : Boolean(draft.isPaid);
  const notes = clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX);

  return {
    ownerId,
    vehicleId,
    category,
    title,
    provider,
    amount,
    date,
    dueDate,
    isPaid,
    odometerKm,
    downPayment,
    totalInstallments,
    paidInstallments,
    notes,
  };
}

function sanitizePropertyDraft(ownerId: string, draft: Partial<PropertyDraftInput>) {
  const name = clampString(draft.name, 80) || 'Imóvel';
  const address = clampString(draft.address, 120);
  const propertyType: PropertyType = VALID_PROPERTY_TYPES.includes(draft.propertyType as PropertyType)
    ? (draft.propertyType as PropertyType)
    : 'own';
  const notes = clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX);
  return { ownerId, name, address, propertyType, notes };
}

function sanitizePropertyExpenseDraft(ownerId: string, draft: Partial<PropertyExpenseDraftInput>) {
  const propertyId = clampString(draft.propertyId, 128);
  if (!SAFE_ID_RE.test(propertyId)) {
    throw new Error('Selecione um imóvel válido.');
  }
  const category = VALID_PROPERTY_CATEGORIES.includes(draft.category as PropertyExpenseCategory)
    ? (draft.category as PropertyExpenseCategory)
    : 'other';
  const title = clampString(draft.title, BLUEPRINT_LIMITS.TITLE_MAX) || 'Despesa do Imóvel';
  const provider = clampString(draft.provider, BLUEPRINT_LIMITS.PROVIDER_MAX);
  const amount = roundMoney(clampNumber(draft.amount, 0.01, BLUEPRINT_LIMITS.MAX_BUDGET));
  const date = normalizeDateString(draft.date, todayISO());
  const dueDate = normalizeOptionalDateString(draft.dueDate);
  const downPayment =
    category === 'mortgage' ? roundMoney(clampNumber(draft.downPayment, 0, 100_000_000)) : 0;
  const totalInstallments =
    category === 'mortgage'
      ? Math.round(clampNumber(draft.totalInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS))
      : 0;
  const paidInstallments =
    category === 'mortgage'
      ? Math.min(
          totalInstallments > 0 ? totalInstallments : BLUEPRINT_LIMITS.MAX_INSTALLMENTS,
          Math.round(clampNumber(draft.paidInstallments, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS)),
        )
      : 0;
  const isPaid =
    category === 'mortgage' && totalInstallments > 0
      ? paidInstallments >= totalInstallments
      : Boolean(draft.isPaid);
  const notes = clampString(draft.notes, BLUEPRINT_LIMITS.NOTES_MAX);

  return {
    ownerId,
    propertyId,
    category,
    title,
    provider,
    amount,
    date,
    dueDate,
    isPaid,
    downPayment,
    totalInstallments,
    paidInstallments,
    notes,
  };
}

function sanitizeAppConfig(config: AppConfig, updatedBy: string) {
  const enabledCategories = config.enabledCategories.filter((c) =>
    VALID_CATEGORIES.includes(c),
  );
  return {
    appName: clampString(config.appName, BLUEPRINT_LIMITS.APP_NAME_MAX) || DEFAULT_APP_CONFIG.appName,
    appSubtitle: clampString(config.appSubtitle, BLUEPRINT_LIMITS.APP_SUBTITLE_MAX),
    environmentTheme: VALID_THEMES.includes(config.environmentTheme)
      ? config.environmentTheme
      : DEFAULT_APP_CONFIG.environmentTheme,
    defaultCurrency: VALID_CURRENCIES.includes(config.defaultCurrency)
      ? config.defaultCurrency
      : DEFAULT_APP_CONFIG.defaultCurrency,
    defaultAlertDays: Math.round(
      clampNumber(config.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS),
    ),
    defaultPayoffStrategy: VALID_STRATEGIES.includes(config.defaultPayoffStrategy)
      ? config.defaultPayoffStrategy
      : DEFAULT_APP_CONFIG.defaultPayoffStrategy,
    defaultMonthlyBudget: roundMoney(
      clampNumber(config.defaultMonthlyBudget, 0, BLUEPRINT_LIMITS.MAX_BUDGET),
    ),
    allowSampleDataButton: Boolean(config.allowSampleDataButton),
    enabledCategories:
      enabledCategories.length > 0 ? enabledCategories : DEFAULT_APP_CONFIG.enabledCategories,
    maintenanceNotice: clampString(config.maintenanceNotice, BLUEPRINT_LIMITS.NOTICE_MAX),
    updatedBy,
  };
}

// --- AUTH & SETUP ---
export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const metaPath = 'appMeta/setup';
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
      needsAdminSetup: false,
      appName: clampString(data.appName, BLUEPRINT_LIMITS.APP_NAME_MAX) || DEFAULT_APP_CONFIG.appName,
      appSubtitle: clampString(data.appSubtitle, BLUEPRINT_LIMITS.APP_SUBTITLE_MAX),
      environmentTheme: VALID_THEMES.includes(data.environmentTheme)
        ? data.environmentTheme
        : DEFAULT_APP_CONFIG.environmentTheme,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, metaPath);
  }
}

export async function bootstrapInitialAdmin(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AuthSessionResponse> {
  authMutationDepth += 1;
  try {
    const cleanUsername = normalizeUsername(payload.username);
    if (!USERNAME_RE.test(cleanUsername)) {
      throw new Error('O nome de utilizador deve ter 2 a 40 caracteres (letras, números, _ . -).');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
    }

    const setupSnap = await getDocFromServer(doc(db, 'appMeta', 'setup')).catch(() => null);
    if (setupSnap?.exists()) {
      throw new Error('O aplicativo já foi configurado. Inicie sessão com a sua conta existente.');
    }

    const email = usernameToSyntheticEmail(cleanUsername);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, email, payload.password);
    } catch (error) {
      throw mapFirebaseAuthError(error, 'signup');
    }

    const uid = cred.user.uid;
    const cleanDisplayName =
      clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || cleanUsername;
    const sanitizedConfig = sanitizeAppConfig(DEFAULT_APP_CONFIG, uid);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'appMeta', 'setup'), {
        initialized: true,
        appName: sanitizedConfig.appName,
        appSubtitle: sanitizedConfig.appSubtitle,
        environmentTheme: sanitizedConfig.environmentTheme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'appAdmins', uid), {
        uid,
        grantedBy: uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'appSettings', 'global'), {
        ...sanitizedConfig,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'accounts', uid), {
        ownerId: uid,
        username: cleanUsername,
        usernameLower: cleanUsername.toLowerCase(),
        displayName: cleanDisplayName,
        role: 'admin',
        isActive: true,
        monthlyBudget: sanitizedConfig.defaultMonthlyBudget,
        payoffStrategy: sanitizedConfig.defaultPayoffStrategy,
        defaultAlertDays: sanitizedConfig.defaultAlertDays,
        currency: sanitizedConfig.defaultCurrency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      await deleteUser(cred.user).catch(() => undefined);
      handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}`);
    }

    return {
      token: uid,
      user: {
        id: uid,
        username: cleanUsername,
        displayName: cleanDisplayName,
        role: 'admin',
        isActive: true,
      },
      appConfig: DEFAULT_APP_CONFIG,
      settings: {
        ownerId: uid,
        monthlyBudget: sanitizedConfig.defaultMonthlyBudget,
        payoffStrategy: sanitizedConfig.defaultPayoffStrategy,
        defaultAlertDays: sanitizedConfig.defaultAlertDays,
        currency: sanitizedConfig.defaultCurrency,
      },
    };
  } finally {
    authMutationDepth = Math.max(0, authMutationDepth - 1);
  }
}

export async function loginWithCredentials(payload: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  authMutationDepth += 1;
  try {
    const cleanUsername = normalizeUsername(payload.username);
    if (!cleanUsername || !payload.password) {
      throw new Error('Introduza o utilizador e a palavra-passe.');
    }

    let cred;
    try {
      cred = await signInWithEmailAndPassword(
        auth,
        usernameToSyntheticEmail(cleanUsername),
        payload.password,
      );
    } catch (error) {
      throw mapFirebaseAuthError(error, 'login');
    }

    const session = await restoreSessionFromFirebaseUser(cred.user);
    if (!session) {
      await signOut(auth).catch(() => undefined);
      throw new Error('Conta desativada ou não encontrada nesta base de dados.');
    }
    return session;
  } finally {
    authMutationDepth = Math.max(0, authMutationDepth - 1);
  }
}

export async function restoreSessionFromFirebaseUser(
  fbUser: FirebaseUser,
): Promise<AuthSessionResponse | null> {
  const uid = fbUser.uid;
  try {
    const [accSnap, cfgSnap] = await Promise.all([
      getDocFromServer(doc(db, 'accounts', uid)).catch(() => getDoc(doc(db, 'accounts', uid))),
      getDocFromServer(doc(db, 'appSettings', 'global')).catch(() =>
        getDoc(doc(db, 'appSettings', 'global')),
      ),
    ]);

    if (!accSnap.exists()) {
      return null;
    }

    const { user, settings } = docToAccountData(uid, accSnap.data());
    if (!user.isActive) {
      await signOut(auth).catch(() => undefined);
      return null;
    }

    const appConfig = cfgSnap.exists() ? docToAppConfig(cfgSnap.data()) : DEFAULT_APP_CONFIG;
    return {
      token: uid,
      user,
      appConfig,
      settings,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${uid}`);
  }
}

export async function signOutSession(): Promise<void> {
  await signOut(auth);
}

// --- LIVE REAL-TIME WORKSPACE SYNC ---
export interface LiveWorkspaceHandlers {
  onAppConfig: (config: AppConfig) => void;
  onAccount: (user: AuthUser, settings: UserPlanSettings) => void;
  onObligations: (obligations: Obligation[]) => void;
  onPayments: (payments: PaymentRecord[]) => void;
  onVehicles: (vehicles: Vehicle[]) => void;
  onVehicleExpenses: (expenses: VehicleExpense[]) => void;
  onProperties: (properties: Property[]) => void;
  onPropertyExpenses: (expenses: PropertyExpense[]) => void;
  onAccountRevoked: () => void;
  onInitialSyncDone: () => void;
  onError: (error: Error) => void;
}

export function subscribeWorkspaceLive(
  uid: string,
  handlers: LiveWorkspaceHandlers,
): () => void {
  const loadedFlags = {
    config: false,
    account: false,
    obligations: false,
    payments: false,
    vehicles: false,
    expenses: false,
    properties: false,
    propertyExpenses: false,
  };
  let initialNotified = false;

  const markLoaded = (key: keyof typeof loadedFlags) => {
    loadedFlags[key] = true;
    if (
      !initialNotified &&
      loadedFlags.config &&
      loadedFlags.account &&
      loadedFlags.obligations &&
      loadedFlags.payments &&
      loadedFlags.vehicles &&
      loadedFlags.expenses &&
      loadedFlags.properties &&
      loadedFlags.propertyExpenses
    ) {
      initialNotified = true;
      handlers.onInitialSyncDone();
    }
  };

  const reportError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      handlers.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubConfig = onSnapshot(
    doc(db, 'appSettings', 'global'),
    (snap) => {
      if (snap.exists()) {
        handlers.onAppConfig(docToAppConfig(snap.data()));
      }
      markLoaded('config');
    },
    (err) => reportError(err, OperationType.GET, 'appSettings/global'),
  );

  const unsubAccount = onSnapshot(
    doc(db, 'accounts', uid),
    (snap) => {
      if (!snap.exists()) {
        handlers.onAccountRevoked();
        return;
      }
      const { user, settings } = docToAccountData(uid, snap.data());
      if (!user.isActive) {
        handlers.onAccountRevoked();
        return;
      }
      handlers.onAccount(user, settings);
      markLoaded('account');
    },
    (err) => reportError(err, OperationType.GET, `accounts/${uid}`),
  );

  const obligationsPath = `accounts/${uid}/obligations`;
  const unsubObligations = onSnapshot(
    query(collection(db, 'accounts', uid, 'obligations'), where('ownerId', '==', uid), limit(500)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToObligation(d.id, d.data()))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
      handlers.onObligations(items);
      markLoaded('obligations');
    },
    (err) => reportError(err, OperationType.LIST, obligationsPath),
  );

  const paymentsPath = `accounts/${uid}/payments`;
  const unsubPayments = onSnapshot(
    query(collection(db, 'accounts', uid, 'payments'), where('ownerId', '==', uid), limit(500)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToPayment(d.id, d.data()))
        .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
      handlers.onPayments(items);
      markLoaded('payments');
    },
    (err) => reportError(err, OperationType.LIST, paymentsPath),
  );

  const vehiclesPath = `accounts/${uid}/vehicles`;
  const unsubVehicles = onSnapshot(
    query(collection(db, 'accounts', uid, 'vehicles'), where('ownerId', '==', uid), limit(200)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToVehicle(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name));
      handlers.onVehicles(items);
      markLoaded('vehicles');
    },
    (err) => reportError(err, OperationType.LIST, vehiclesPath),
  );

  const expensesPath = `accounts/${uid}/vehicleExpenses`;
  const unsubExpenses = onSnapshot(
    query(
      collection(db, 'accounts', uid, 'vehicleExpenses'),
      where('ownerId', '==', uid),
      limit(500),
    ),
    (snap) => {
      const items = snap.docs
        .map((d) => docToVehicleExpense(d.id, d.data()))
        .sort((a, b) => b.date.localeCompare(a.date));
      handlers.onVehicleExpenses(items);
      markLoaded('expenses');
    },
    (err) => reportError(err, OperationType.LIST, expensesPath),
  );

  const propertyPath = `accounts/${uid}/properties`;
  const unsubProperties = onSnapshot(
    query(collection(db, 'accounts', uid, 'properties'), where('ownerId', '==', uid), limit(200)),
    (snap) => {
      const items = snap.docs
        .map((d) => docToProperty(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name));
      handlers.onProperties(items);
      markLoaded('properties');
    },
    (err) => reportError(err, OperationType.LIST, propertyPath),
  );

  const propertyExpensesPath = `accounts/${uid}/propertyExpenses`;
  const unsubPropertyExpenses = onSnapshot(
    query(
      collection(db, 'accounts', uid, 'propertyExpenses'),
      where('ownerId', '==', uid),
      limit(500),
    ),
    (snap) => {
      const items = snap.docs
        .map((d) => docToPropertyExpense(d.id, d.data()))
        .sort((a, b) => b.date.localeCompare(a.date));
      handlers.onPropertyExpenses(items);
      markLoaded('propertyExpenses');
    },
    (err) => reportError(err, OperationType.LIST, propertyExpensesPath),
  );

  return () => {
    unsubConfig();
    unsubAccount();
    unsubObligations();
    unsubPayments();
    unsubVehicles();
    unsubExpenses();
    unsubProperties();
    unsubPropertyExpenses();
  };
}

export function subscribeAdminUsersLive(
  onUsers: (users: AuthUser[]) => void,
  onError: (error: Error) => void,
): () => void {
  const path = 'accounts';
  return onSnapshot(
    query(collection(db, 'accounts'), limit(200)),
    (snap) => {
      const users = snap.docs
        .map((d) => docToAccountData(d.id, d.data()).user)
        .sort((a, b) => a.username.localeCompare(b.username));
      onUsers(users);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function fetchWorkspace(_token: string): Promise<WorkspaceResponse> {
  const uid = requireActiveUid();
  try {
    const [accSnap, cfgSnap, obSnap, paySnap, vehSnap, expSnap, propSnap, propExpSnap] =
      await Promise.all([
        getDoc(doc(db, 'accounts', uid)),
        getDoc(doc(db, 'appSettings', 'global')),
        getDocs(
          query(collection(db, 'accounts', uid, 'obligations'), where('ownerId', '==', uid), limit(500)),
        ),
        getDocs(
          query(collection(db, 'accounts', uid, 'payments'), where('ownerId', '==', uid), limit(500)),
        ),
        getDocs(
          query(collection(db, 'accounts', uid, 'vehicles'), where('ownerId', '==', uid), limit(200)),
        ),
        getDocs(
          query(
            collection(db, 'accounts', uid, 'vehicleExpenses'),
            where('ownerId', '==', uid),
            limit(500),
          ),
        ),
        getDocs(
          query(collection(db, 'accounts', uid, 'properties'), where('ownerId', '==', uid), limit(200)),
        ),
        getDocs(
          query(
            collection(db, 'accounts', uid, 'propertyExpenses'),
            where('ownerId', '==', uid),
            limit(500),
          ),
        ),
      ]);

    if (!accSnap.exists()) {
      throw new Error('Conta não encontrada.');
    }
    const { user, settings } = docToAccountData(uid, accSnap.data());
    const appConfig = cfgSnap.exists() ? docToAppConfig(cfgSnap.data()) : DEFAULT_APP_CONFIG;

    return {
      user,
      appConfig,
      settings,
      obligations: obSnap.docs
        .map((d) => docToObligation(d.id, d.data()))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      payments: paySnap.docs
        .map((d) => docToPayment(d.id, d.data()))
        .sort((a, b) => b.paidDate.localeCompare(a.paidDate)),
      vehicles: vehSnap.docs
        .map((d) => docToVehicle(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name)),
      vehicleExpenses: expSnap.docs
        .map((d) => docToVehicleExpense(d.id, d.data()))
        .sort((a, b) => b.date.localeCompare(a.date)),
      properties: propSnap.docs
        .map((d) => docToProperty(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name)),
      propertyExpenses: propExpSnap.docs
        .map((d) => docToPropertyExpense(d.id, d.data()))
        .sort((a, b) => b.date.localeCompare(a.date)),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${uid}`);
  }
}

export async function restoreWorkspaceApi(
  _token: string,
  payload: WorkspaceRestorePayload,
): Promise<WorkspaceRestoreResponse> {
  const uid = requireActiveUid();
  try {
    const current = await fetchWorkspace(uid);
    const existingObIds = new Set(current.obligations.map((o) => o.id));
    const existingPayIds = new Set(current.payments.map((p) => p.id));
    const existingVehIds = new Set(current.vehicles.map((v) => v.id));
    const existingExpIds = new Set(current.vehicleExpenses.map((ve) => ve.id));
    const existingPropIds = new Set(current.properties.map((p) => p.id));
    const existingPropExpIds = new Set(current.propertyExpenses.map((pe) => pe.id));

    const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown>; merge?: boolean }> = [];
    let restoredOb = 0;
    let restoredPay = 0;
    let restoredVeh = 0;
    let restoredExp = 0;
    let restoredProp = 0;
    let restoredPropExp = 0;

    if (payload.overwriteSettings && payload.settings) {
      ops.push({
        ref: doc(db, 'accounts', uid),
        data: {
          monthlyBudget: roundMoney(
            clampNumber(
              payload.settings.monthlyBudget ?? current.settings.monthlyBudget,
              0,
              BLUEPRINT_LIMITS.MAX_BUDGET,
            ),
          ),
          payoffStrategy: VALID_STRATEGIES.includes(
            payload.settings.payoffStrategy as PayoffStrategy,
          )
            ? payload.settings.payoffStrategy
            : current.settings.payoffStrategy,
          defaultAlertDays: Math.round(
            clampNumber(
              payload.settings.defaultAlertDays ?? current.settings.defaultAlertDays,
              0,
              BLUEPRINT_LIMITS.MAX_ALERT_DAYS,
            ),
          ),
          currency: VALID_CURRENCIES.includes(payload.settings.currency as CurrencyCode)
            ? payload.settings.currency
            : current.settings.currency,
          updatedAt: serverTimestamp(),
        },
        merge: true,
      });
    }

    for (const rawOb of payload.obligations ?? []) {
      const id = normalizeSafeId(rawOb.id, 'ob');
      if (existingObIds.has(id)) continue;
      existingObIds.add(id);
      const clean = sanitizeObligationDraft(uid, rawOb);
      ops.push({
        ref: doc(db, 'accounts', uid, 'obligations', id),
        data: {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      restoredOb += 1;
    }

    for (const rawPay of payload.payments ?? []) {
      const id = normalizeSafeId(rawPay.id, 'pay');
      const obId = typeof rawPay.obligationId === 'string' ? rawPay.obligationId.trim() : '';
      if (existingPayIds.has(id) || !SAFE_ID_RE.test(obId) || !existingObIds.has(obId)) {
        continue;
      }
      existingPayIds.add(id);
      ops.push({
        ref: doc(db, 'accounts', uid, 'payments', id),
        data: {
          ownerId: uid,
          obligationId: obId,
          obligationTitle: clampString(rawPay.obligationTitle, BLUEPRINT_LIMITS.TITLE_MAX) || 'Pagamento',
          category: VALID_CATEGORIES.includes(rawPay.category as ObligationCategory)
            ? rawPay.category
            : 'other',
          amount: roundMoney(clampNumber(rawPay.amount, 0.01, BLUEPRINT_LIMITS.MAX_BUDGET)),
          paidDate: normalizeDateString(rawPay.paidDate, todayISO()),
          installmentNumber: Math.round(
            clampNumber(rawPay.installmentNumber, 0, BLUEPRINT_LIMITS.MAX_INSTALLMENTS),
          ),
          note: clampString(rawPay.note, BLUEPRINT_LIMITS.PAYMENT_NOTE_MAX),
          createdAt: serverTimestamp(),
        },
      });
      restoredPay += 1;
    }

    for (const rawVeh of payload.vehicles ?? []) {
      const id = normalizeSafeId(rawVeh.id, 'veh');
      if (existingVehIds.has(id)) continue;
      existingVehIds.add(id);
      const clean = sanitizeVehicleDraft(uid, rawVeh);
      ops.push({
        ref: doc(db, 'accounts', uid, 'vehicles', id),
        data: {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      restoredVeh += 1;
    }

    for (const rawExp of payload.vehicleExpenses ?? []) {
      const id = normalizeSafeId(rawExp.id, 'vexp');
      const vehId = typeof rawExp.vehicleId === 'string' ? rawExp.vehicleId.trim() : '';
      if (existingExpIds.has(id) || !SAFE_ID_RE.test(vehId) || !existingVehIds.has(vehId)) {
        continue;
      }
      existingExpIds.add(id);
      const clean = sanitizeVehicleExpenseDraft(uid, { ...rawExp, vehicleId: vehId });
      ops.push({
        ref: doc(db, 'accounts', uid, 'vehicleExpenses', id),
        data: {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      restoredExp += 1;
    }

    for (const rawProp of payload.properties ?? []) {
      const id = normalizeSafeId(rawProp.id, 'prop');
      if (existingPropIds.has(id)) continue;
      existingPropIds.add(id);
      const clean = sanitizePropertyDraft(uid, rawProp);
      ops.push({
        ref: doc(db, 'accounts', uid, 'properties', id),
        data: {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      restoredProp += 1;
    }

    for (const rawPropExp of payload.propertyExpenses ?? []) {
      const id = normalizeSafeId(rawPropExp.id, 'pexp');
      const propId = typeof rawPropExp.propertyId === 'string' ? rawPropExp.propertyId.trim() : '';
      if (existingPropExpIds.has(id) || !SAFE_ID_RE.test(propId) || !existingPropIds.has(propId)) {
        continue;
      }
      existingPropExpIds.add(id);
      const clean = sanitizePropertyExpenseDraft(uid, { ...rawPropExp, propertyId: propId });
      ops.push({
        ref: doc(db, 'accounts', uid, 'propertyExpenses', id),
        data: {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      restoredPropExp += 1;
    }

    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.merge) {
          batch.update(op.ref, op.data);
        } else {
          batch.set(op.ref, op.data);
        }
      }
      await batch.commit();
    }

    const updatedWorkspace = await fetchWorkspace(uid);
    return {
      restored: {
        obligations: restoredOb,
        payments: restoredPay,
        vehicles: restoredVeh,
        vehicleExpenses: restoredExp,
        properties: restoredProp,
        propertyExpenses: restoredPropExp,
      },
      workspace: updatedWorkspace,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}`);
  }
}

export async function changeOwnPassword(
  _token: string,
  payload: { currentPassword: string; newPassword: string },
): Promise<{ token: string; user: AuthUser }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) {
    throw new Error('Sessão expirada. Inicie sessão novamente.');
  }
  if (!payload.newPassword || payload.newPassword.length < 6) {
    throw new Error('A nova palavra-passe deve ter pelo menos 6 caracteres.');
  }
  try {
    const credential = EmailAuthProvider.credential(fbUser.email, payload.currentPassword);
    await reauthenticateWithCredential(fbUser, credential);
    await updatePassword(fbUser, payload.newPassword);
  } catch (error) {
    throw mapFirebaseAuthError(error, 'password');
  }

  const accSnap = await getDoc(doc(db, 'accounts', fbUser.uid));
  const user = accSnap.exists()
    ? docToAccountData(fbUser.uid, accSnap.data()).user
    : {
        id: fbUser.uid,
        username: fbUser.email.split('@')[0],
        displayName: fbUser.email.split('@')[0],
        role: 'user' as UserRole,
        isActive: true,
      };
  return { token: fbUser.uid, user };
}

export async function saveUserPlanSettings(
  _token: string,
  updates: {
    monthlyBudget: number;
    payoffStrategy: PayoffStrategy;
    defaultAlertDays: number;
    currency: CurrencyCode;
  },
): Promise<{ settings: UserPlanSettings }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}`;
  const clean = {
    monthlyBudget: roundMoney(clampNumber(updates.monthlyBudget, 0, BLUEPRINT_LIMITS.MAX_BUDGET)),
    payoffStrategy: VALID_STRATEGIES.includes(updates.payoffStrategy)
      ? updates.payoffStrategy
      : 'avalanche',
    defaultAlertDays: Math.round(
      clampNumber(updates.defaultAlertDays, 0, BLUEPRINT_LIMITS.MAX_ALERT_DAYS),
    ),
    currency: VALID_CURRENCIES.includes(updates.currency) ? updates.currency : 'EUR',
  };
  try {
    await updateDoc(doc(db, 'accounts', uid), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return {
      settings: {
        ownerId: uid,
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createObligationApi(
  _token: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  const uid = requireActiveUid();
  const id = createDocId('ob');
  const path = `accounts/${uid}/obligations/${id}`;
  const clean = sanitizeObligationDraft(uid, draft);
  try {
    await setDoc(doc(db, 'accounts', uid, 'obligations', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      obligation: {
        id,
        ...clean,
        createdAt: now,
        updatedAt: now,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateObligationApi(
  _token: string,
  id: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/obligations/${id}`;
  const clean = sanitizeObligationDraft(uid, draft);
  try {
    await updateDoc(doc(db, 'accounts', uid, 'obligations', id), {
      title: clean.title,
      provider: clean.provider,
      category: clean.category,
      kind: clean.kind,
      installmentAmount: clean.installmentAmount,
      downPayment: clean.downPayment,
      totalAmount: clean.totalAmount,
      remainingAmount: clean.remainingAmount,
      totalInstallments: clean.totalInstallments,
      paidInstallments: clean.paidInstallments,
      interestRateMonthly: clean.interestRateMonthly,
      startDate: clean.startDate,
      nextDueDate: clean.nextDueDate,
      contractPeriod: clean.contractPeriod,
      contractEndDate: clean.contractEndDate,
      autoRenew: clean.autoRenew,
      alertDaysBefore: clean.alertDaysBefore,
      status: clean.status,
      notes: clean.notes,
      updatedAt: serverTimestamp(),
    });
    return {
      obligation: {
        id,
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface RenewContractInput {
  contractPeriod: ContractPeriod;
  startDate: string;
  contractEndDate: string;
  nextDueDate: string;
  installmentAmount: number;
  autoRenew: boolean;
  notes?: string;
}

export async function renewObligationContractApi(
  _token: string,
  id: string,
  input: RenewContractInput,
): Promise<{ obligation: Obligation }> {
  const uid = requireActiveUid();
  const obRef = doc(db, 'accounts', uid, 'obligations', id);
  const path = `accounts/${uid}/obligations/${id}`;
  try {
    const snap = await getDoc(obRef);
    if (!snap.exists()) {
      throw new Error('Compromisso não encontrado.');
    }
    const existing = docToObligation(id, snap.data());
    if (existing.status === 'paid_off') {
      throw new Error('Este compromisso já se encontra quitado.');
    }

    const contractPeriod = VALID_CONTRACT_PERIODS.includes(input.contractPeriod)
      ? input.contractPeriod
      : existing.contractPeriod;
    const startDate = normalizeDateString(input.startDate, todayISO());
    const fallbackEnd = addMonthsISO(startDate, CONTRACT_PERIOD_META[contractPeriod].months);
    const contractEndDate = normalizeDateString(input.contractEndDate, fallbackEnd);
    const nextDueDate = normalizeDateString(input.nextDueDate, existing.nextDueDate);
    const installmentAmount = roundMoney(
      clampNumber(input.installmentAmount, 0.01, BLUEPRINT_LIMITS.MAX_BUDGET),
    );
    const totalAmount = roundMoney(
      installmentAmount * (CONTRACT_PERIOD_META[contractPeriod]?.months ?? 1),
    );
    const autoRenew = Boolean(input.autoRenew);
    const notes =
      typeof input.notes === 'string'
        ? clampString(input.notes, BLUEPRINT_LIMITS.NOTES_MAX)
        : existing.notes;

    await updateDoc(obRef, {
      contractPeriod,
      startDate,
      contractEndDate,
      nextDueDate,
      installmentAmount,
      totalAmount,
      autoRenew,
      status: 'active',
      notes,
      updatedAt: serverTimestamp(),
    });

    return {
      obligation: {
        ...existing,
        contractPeriod,
        startDate,
        contractEndDate,
        nextDueDate,
        installmentAmount,
        totalAmount,
        autoRenew,
        status: 'active',
        notes,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteObligationApi(_token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/obligations/${id}`;
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'obligations', id));
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function payObligationApi(
  _token: string,
  id: string,
  options: {
    amount: number;
    paidDate: string;
    note: string;
    advanceDueDate: boolean;
    installmentsCount?: number;
  },
): Promise<{ obligation: Obligation; payment: PaymentRecord }> {
  const uid = requireActiveUid();
  const obRef = doc(db, 'accounts', uid, 'obligations', id);
  const path = `accounts/${uid}/obligations/${id}`;
  try {
    const snap = await getDoc(obRef);
    if (!snap.exists()) {
      throw new Error('Obrigação não encontrada.');
    }
    const existing = docToObligation(id, snap.data());
    if (existing.status === 'paid_off') {
      throw new Error('Esta obrigação já se encontra quitada.');
    }

    const amount = roundMoney(clampNumber(options.amount, 0.01, BLUEPRINT_LIMITS.MAX_BUDGET));
    const paidDate = normalizeDateString(options.paidDate, todayISO());
    const note = clampString(options.note, BLUEPRINT_LIMITS.PAYMENT_NOTE_MAX);
    const stepCount =
      existing.kind === 'installment'
        ? Math.max(1, Math.round(options.installmentsCount ?? 1))
        : 1;

    let nextRemaining = existing.remainingAmount;
    let nextPaidInstallments = existing.paidInstallments;
    let nextStatus: ObligationStatus = existing.status;

    if (existing.kind === 'installment') {
      nextPaidInstallments = Math.min(
        existing.totalInstallments || existing.paidInstallments + stepCount,
        existing.paidInstallments + stepCount,
      );
      nextRemaining = roundMoney(Math.max(0, existing.remainingAmount - amount));
      if (
        (existing.totalInstallments > 0 && nextPaidInstallments >= existing.totalInstallments) ||
        nextRemaining <= 0
      ) {
        nextRemaining = 0;
        nextStatus = 'paid_off';
      }
    } else if (existing.kind === 'card_debt') {
      nextRemaining = roundMoney(Math.max(0, existing.remainingAmount - amount));
      nextPaidInstallments = existing.paidInstallments + 1;
      if (nextRemaining <= 0) {
        nextRemaining = 0;
        nextStatus = 'paid_off';
      }
    } else {
      nextPaidInstallments = existing.paidInstallments + 1;
    }

    const nextDueDate =
      options.advanceDueDate && nextStatus !== 'paid_off'
        ? addMonthsISO(existing.nextDueDate, stepCount)
        : existing.nextDueDate;

    let nextStartDate = existing.startDate;
    let nextContractEndDate = existing.contractEndDate;
    if (
      existing.kind === 'recurring' &&
      existing.autoRenew &&
      existing.contractEndDate &&
      nextDueDate >= existing.contractEndDate
    ) {
      const periodMonths = CONTRACT_PERIOD_META[existing.contractPeriod]?.months ?? 1;
      let cursorStart = existing.contractEndDate;
      let cursorEnd = addMonthsISO(cursorStart, periodMonths);
      while (nextDueDate >= cursorEnd) {
        cursorStart = cursorEnd;
        cursorEnd = addMonthsISO(cursorStart, periodMonths);
      }
      nextStartDate = cursorStart;
      nextContractEndDate = cursorEnd;
    }

    const paymentId = createDocId('pay');
    const installmentNumber =
      existing.kind === 'installment' || existing.kind === 'recurring' ? nextPaidInstallments : 0;

    const paymentPayload = {
      ownerId: uid,
      obligationId: id,
      obligationTitle: existing.title,
      category: existing.category,
      amount,
      paidDate,
      installmentNumber,
      note,
    };

    const batch = writeBatch(db);
    batch.update(obRef, {
      remainingAmount: nextRemaining,
      paidInstallments: nextPaidInstallments,
      nextDueDate,
      status: nextStatus,
      startDate: nextStartDate,
      contractEndDate: nextContractEndDate,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'accounts', uid, 'payments', paymentId), {
      ...paymentPayload,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    const now = new Date().toISOString();
    return {
      obligation: {
        ...existing,
        remainingAmount: nextRemaining,
        paidInstallments: nextPaidInstallments,
        nextDueDate,
        startDate: nextStartDate,
        contractEndDate: nextContractEndDate,
        status: nextStatus,
        updatedAt: now,
      },
      payment: {
        id: paymentId,
        ...paymentPayload,
        createdAt: now,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedSamplesApi(_token: string): Promise<{ obligations: Obligation[] }> {
  const uid = requireActiveUid();
  const baseDate = todayISO();
  const samples: ObligationDraftInput[] = [
    {
      title: 'Cartão de Crédito Visa',
      provider: 'Banco Exemplo',
      category: 'cards',
      kind: 'card_debt',
      installmentAmount: 180,
      downPayment: 0,
      totalAmount: 2400,
      remainingAmount: 1850,
      totalInstallments: 0,
      paidInstallments: 3,
      interestRateMonthly: 1.9,
      startDate: addMonthsISO(baseDate, -3),
      nextDueDate: addMonthsISO(baseDate, 0),
      alertDaysBefore: 5,
      status: 'active',
      notes: 'Exemplo inicial de dívida de cartão',
    },
    {
      title: 'Financiamento Equipamento',
      provider: 'Financeira Exemplo',
      category: 'financing',
      kind: 'installment',
      installmentAmount: 95,
      downPayment: 0,
      totalAmount: 1140,
      remainingAmount: 760,
      totalInstallments: 12,
      paidInstallments: 4,
      interestRateMonthly: 0.8,
      startDate: addMonthsISO(baseDate, -4),
      nextDueDate: addMonthsISO(baseDate, 1),
      alertDaysBefore: 5,
      status: 'active',
      notes: 'Exemplo inicial de prestação parcelada',
    },
    {
      title: 'Mensalidade Ginásio',
      provider: 'Fitness Club',
      category: 'gym',
      kind: 'recurring',
      installmentAmount: 39.9,
      downPayment: 0,
      totalAmount: 478.8,
      remainingAmount: 0,
      totalInstallments: 0,
      paidInstallments: 6,
      interestRateMonthly: 0,
      startDate: addMonthsISO(baseDate, -2),
      nextDueDate: addMonthsISO(baseDate, 0),
      contractPeriod: 'annual',
      contractEndDate: addMonthsISO(baseDate, 10),
      autoRenew: true,
      alertDaysBefore: 3,
      status: 'active',
      notes: 'Mensalidade fixa com contrato anual',
    },
  ];

  try {
    const batch = writeBatch(db);
    const created: Obligation[] = [];
    const now = new Date().toISOString();

    for (const draft of samples) {
      const id = createDocId('ob');
      const clean = sanitizeObligationDraft(uid, draft);
      batch.set(doc(db, 'accounts', uid, 'obligations', id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({
        id,
        ...clean,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
    return { obligations: created };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounts/${uid}/obligations`);
  }
}

export async function deletePaymentApi(_token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/payments/${id}`;
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'payments', id));
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- VEHICLE API ---
export async function createVehicleApi(
  _token: string,
  draft: VehicleDraftInput,
): Promise<{ vehicle: Vehicle }> {
  const uid = requireActiveUid();
  const id = createDocId('veh');
  const path = `accounts/${uid}/vehicles/${id}`;
  const clean = sanitizeVehicleDraft(uid, draft);
  try {
    await setDoc(doc(db, 'accounts', uid, 'vehicles', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      vehicle: {
        id,
        ...clean,
        createdAt: now,
        updatedAt: now,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVehicleApi(
  _token: string,
  id: string,
  draft: VehicleDraftInput,
): Promise<{ vehicle: Vehicle }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/vehicles/${id}`;
  const clean = sanitizeVehicleDraft(uid, draft);
  try {
    await updateDoc(doc(db, 'accounts', uid, 'vehicles', id), {
      name: clean.name,
      plate: clean.plate,
      year: clean.year,
      notes: clean.notes,
      updatedAt: serverTimestamp(),
    });
    return {
      vehicle: {
        id,
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVehicleApi(_token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/vehicles/${id}`;
  try {
    const expSnap = await getDocs(
      query(
        collection(db, 'accounts', uid, 'vehicleExpenses'),
        where('ownerId', '==', uid),
        where('vehicleId', '==', id),
        limit(400),
      ),
    );
    const batch = writeBatch(db);
    for (const d of expSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'accounts', uid, 'vehicles', id));
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createVehicleExpenseApi(
  _token: string,
  draft: VehicleExpenseDraftInput,
): Promise<{ expense: VehicleExpense }> {
  const uid = requireActiveUid();
  const id = createDocId('vexp');
  const path = `accounts/${uid}/vehicleExpenses/${id}`;
  const clean = sanitizeVehicleExpenseDraft(uid, draft);
  try {
    await setDoc(doc(db, 'accounts', uid, 'vehicleExpenses', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      expense: {
        id,
        ...clean,
        createdAt: now,
        updatedAt: now,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVehicleExpenseApi(
  _token: string,
  id: string,
  draft: VehicleExpenseDraftInput,
): Promise<{ expense: VehicleExpense }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/vehicleExpenses/${id}`;
  const clean = sanitizeVehicleExpenseDraft(uid, draft);
  try {
    await updateDoc(doc(db, 'accounts', uid, 'vehicleExpenses', id), {
      vehicleId: clean.vehicleId,
      category: clean.category,
      title: clean.title,
      provider: clean.provider,
      amount: clean.amount,
      date: clean.date,
      dueDate: clean.dueDate,
      isPaid: clean.isPaid,
      odometerKm: clean.odometerKm,
      downPayment: clean.downPayment,
      totalInstallments: clean.totalInstallments,
      paidInstallments: clean.paidInstallments,
      notes: clean.notes,
      updatedAt: serverTimestamp(),
    });
    return {
      expense: {
        id,
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleVehicleExpensePaidApi(
  _token: string,
  id: string,
  isPaid?: boolean,
): Promise<{ expense: VehicleExpense }> {
  const uid = requireActiveUid();
  const expRef = doc(db, 'accounts', uid, 'vehicleExpenses', id);
  const path = `accounts/${uid}/vehicleExpenses/${id}`;
  try {
    const snap = await getDoc(expRef);
    if (!snap.exists()) {
      throw new Error('Despesa de veículo não encontrada.');
    }
    const existing = docToVehicleExpense(id, snap.data());
    const nextIsPaid = typeof isPaid === 'boolean' ? isPaid : !existing.isPaid;
    await updateDoc(expRef, {
      isPaid: nextIsPaid,
      updatedAt: serverTimestamp(),
    });
    return {
      expense: {
        ...existing,
        isPaid: nextIsPaid,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function payVehicleExpenseInstallmentApi(
  _token: string,
  id: string,
  options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
): Promise<{ expense: VehicleExpense }> {
  const uid = requireActiveUid();
  const expRef = doc(db, 'accounts', uid, 'vehicleExpenses', id);
  const path = `accounts/${uid}/vehicleExpenses/${id}`;
  try {
    const snap = await getDoc(expRef);
    if (!snap.exists()) {
      throw new Error('Despesa de veículo não encontrada.');
    }
    const existing = docToVehicleExpense(id, snap.data());
    const count = Math.max(1, Math.round(options.count ?? 1));
    const delta = options.revert ? -count : count;

    const maxInstallments =
      existing.totalInstallments > 0
        ? existing.totalInstallments
        : BLUEPRINT_LIMITS.MAX_INSTALLMENTS;
    const nextPaid = Math.min(maxInstallments, Math.max(0, existing.paidInstallments + delta));
    const nextIsPaid = existing.totalInstallments > 0 ? nextPaid >= existing.totalInstallments : existing.isPaid;

    let nextDueDate = existing.dueDate;
    if (options.advanceDueDate && existing.dueDate) {
      nextDueDate = addMonthsISO(existing.dueDate, delta);
    }

    await updateDoc(expRef, {
      paidInstallments: nextPaid,
      dueDate: nextDueDate,
      isPaid: nextIsPaid,
      updatedAt: serverTimestamp(),
    });

    return {
      expense: {
        ...existing,
        paidInstallments: nextPaid,
        dueDate: nextDueDate,
        isPaid: nextIsPaid,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVehicleExpenseApi(
  _token: string,
  id: string,
): Promise<{ ok: boolean }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/vehicleExpenses/${id}`;
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'vehicleExpenses', id));
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- PROPERTY API ---
export async function createPropertyApi(
  _token: string,
  draft: PropertyDraftInput,
): Promise<{ property: Property }> {
  const uid = requireActiveUid();
  const id = createDocId('prop');
  const path = `accounts/${uid}/properties/${id}`;
  const clean = sanitizePropertyDraft(uid, draft);
  try {
    await setDoc(doc(db, 'accounts', uid, 'properties', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      property: {
        id,
        ...clean,
        createdAt: now,
        updatedAt: now,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePropertyApi(
  _token: string,
  id: string,
  draft: PropertyDraftInput,
): Promise<{ property: Property }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/properties/${id}`;
  const clean = sanitizePropertyDraft(uid, draft);
  try {
    await updateDoc(doc(db, 'accounts', uid, 'properties', id), {
      name: clean.name,
      address: clean.address,
      propertyType: clean.propertyType,
      notes: clean.notes,
      updatedAt: serverTimestamp(),
    });
    return {
      property: {
        id,
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePropertyApi(_token: string, id: string): Promise<{ ok: boolean }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/properties/${id}`;
  try {
    const expSnap = await getDocs(
      query(
        collection(db, 'accounts', uid, 'propertyExpenses'),
        where('ownerId', '==', uid),
        where('propertyId', '==', id),
        limit(400),
      ),
    );
    const batch = writeBatch(db);
    for (const d of expSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'accounts', uid, 'properties', id));
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createPropertyExpenseApi(
  _token: string,
  draft: PropertyExpenseDraftInput,
): Promise<{ expense: PropertyExpense }> {
  const uid = requireActiveUid();
  const id = createDocId('pexp');
  const path = `accounts/${uid}/propertyExpenses/${id}`;
  const clean = sanitizePropertyExpenseDraft(uid, draft);
  try {
    await setDoc(doc(db, 'accounts', uid, 'propertyExpenses', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      expense: {
        id,
        ...clean,
        createdAt: now,
        updatedAt: now,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePropertyExpenseApi(
  _token: string,
  id: string,
  draft: PropertyExpenseDraftInput,
): Promise<{ expense: PropertyExpense }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/propertyExpenses/${id}`;
  const clean = sanitizePropertyExpenseDraft(uid, draft);
  try {
    await updateDoc(doc(db, 'accounts', uid, 'propertyExpenses', id), {
      propertyId: clean.propertyId,
      category: clean.category,
      title: clean.title,
      provider: clean.provider,
      amount: clean.amount,
      date: clean.date,
      dueDate: clean.dueDate,
      isPaid: clean.isPaid,
      downPayment: clean.downPayment,
      totalInstallments: clean.totalInstallments,
      paidInstallments: clean.paidInstallments,
      notes: clean.notes,
      updatedAt: serverTimestamp(),
    });
    return {
      expense: {
        id,
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function togglePropertyExpensePaidApi(
  _token: string,
  id: string,
  isPaid?: boolean,
): Promise<{ expense: PropertyExpense }> {
  const uid = requireActiveUid();
  const expRef = doc(db, 'accounts', uid, 'propertyExpenses', id);
  const path = `accounts/${uid}/propertyExpenses/${id}`;
  try {
    const snap = await getDoc(expRef);
    if (!snap.exists()) {
      throw new Error('Despesa de imóvel não encontrada.');
    }
    const existing = docToPropertyExpense(id, snap.data());
    const nextIsPaid = typeof isPaid === 'boolean' ? isPaid : !existing.isPaid;
    await updateDoc(expRef, {
      isPaid: nextIsPaid,
      updatedAt: serverTimestamp(),
    });
    return {
      expense: {
        ...existing,
        isPaid: nextIsPaid,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function payPropertyExpenseInstallmentApi(
  _token: string,
  id: string,
  options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
): Promise<{ expense: PropertyExpense }> {
  const uid = requireActiveUid();
  const expRef = doc(db, 'accounts', uid, 'propertyExpenses', id);
  const path = `accounts/${uid}/propertyExpenses/${id}`;
  try {
    const snap = await getDoc(expRef);
    if (!snap.exists()) {
      throw new Error('Despesa de imóvel não encontrada.');
    }
    const existing = docToPropertyExpense(id, snap.data());
    const count = Math.max(1, Math.round(options.count ?? 1));
    const delta = options.revert ? -count : count;

    const maxInstallments =
      existing.totalInstallments > 0
        ? existing.totalInstallments
        : BLUEPRINT_LIMITS.MAX_INSTALLMENTS;
    const nextPaid = Math.min(maxInstallments, Math.max(0, existing.paidInstallments + delta));
    const nextIsPaid = existing.totalInstallments > 0 ? nextPaid >= existing.totalInstallments : existing.isPaid;

    let nextDueDate = existing.dueDate;
    if (options.advanceDueDate && existing.dueDate) {
      nextDueDate = addMonthsISO(existing.dueDate, delta);
    }

    await updateDoc(expRef, {
      paidInstallments: nextPaid,
      dueDate: nextDueDate,
      isPaid: nextIsPaid,
      updatedAt: serverTimestamp(),
    });

    return {
      expense: {
        ...existing,
        paidInstallments: nextPaid,
        dueDate: nextDueDate,
        isPaid: nextIsPaid,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePropertyExpenseApi(
  _token: string,
  id: string,
): Promise<{ ok: boolean }> {
  const uid = requireActiveUid();
  const path = `accounts/${uid}/propertyExpenses/${id}`;
  try {
    await deleteDoc(doc(db, 'accounts', uid, 'propertyExpenses', id));
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- ADMIN API ---
export async function fetchAdminUsersApi(_token: string): Promise<{ users: AuthUser[] }> {
  requireActiveUid();
  const path = 'accounts';
  try {
    const snap = await getDocs(query(collection(db, 'accounts'), limit(200)));
    const users = snap.docs
      .map((d) => docToAccountData(d.id, d.data()).user)
      .sort((a, b) => a.username.localeCompare(b.username));
    return { users };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAdminUserApi(
  _token: string,
  payload: {
    username: string;
    displayName: string;
    password: string;
    role: UserRole;
    isActive: boolean;
  },
): Promise<{ user: AuthUser }> {
  const adminUid = requireActiveUid();
  const cleanUsername = normalizeUsername(payload.username);
  if (!USERNAME_RE.test(cleanUsername)) {
    throw new Error('O nome de utilizador deve ter 2 a 40 caracteres (letras, números, _ . -).');
  }
  if (!payload.password || payload.password.length < 6) {
    throw new Error('A palavra-passe inicial deve ter pelo menos 6 caracteres.');
  }

  const secondaryAuth = getSecondaryAuth();
  let newUid: string;
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      usernameToSyntheticEmail(cleanUsername),
      payload.password,
    );
    newUid = cred.user.uid;
  } catch (error) {
    throw mapFirebaseAuthError(error, 'signup');
  } finally {
    await signOut(secondaryAuth).catch(() => undefined);
  }

  const cleanDisplayName =
    clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || cleanUsername;
  const role: UserRole = payload.role === 'admin' ? 'admin' : 'user';
  const isActive = Boolean(payload.isActive);

  try {
    const cfgSnap = await getDoc(doc(db, 'appSettings', 'global'));
    const cfg = cfgSnap.exists() ? docToAppConfig(cfgSnap.data()) : DEFAULT_APP_CONFIG;

    const batch = writeBatch(db);
    batch.set(doc(db, 'accounts', newUid), {
      ownerId: newUid,
      username: cleanUsername,
      usernameLower: cleanUsername.toLowerCase(),
      displayName: cleanDisplayName,
      role,
      isActive,
      monthlyBudget: cfg.defaultMonthlyBudget,
      payoffStrategy: cfg.defaultPayoffStrategy,
      defaultAlertDays: cfg.defaultAlertDays,
      currency: cfg.defaultCurrency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (role === 'admin') {
      batch.set(doc(db, 'appAdmins', newUid), {
        uid: newUid,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      user: {
        id: newUid,
        username: cleanUsername,
        displayName: cleanDisplayName,
        role,
        isActive,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounts/${newUid}`);
  }
}

export async function updateAdminUserApi(
  _token: string,
  id: string,
  payload: {
    displayName?: string;
    role?: UserRole;
    isActive?: boolean;
  },
): Promise<{ user: AuthUser }> {
  const adminUid = requireActiveUid();
  const path = `accounts/${id}`;
  try {
    const accRef = doc(db, 'accounts', id);
    const snap = await getDoc(accRef);
    if (!snap.exists()) {
      throw new Error('Conta não encontrada.');
    }
    const current = docToAccountData(id, snap.data()).user;
    const nextDisplayName =
      typeof payload.displayName === 'string'
        ? clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || current.displayName
        : current.displayName;
    const nextRole: UserRole =
      payload.role === 'admin' || payload.role === 'user' ? payload.role : current.role;
    const nextIsActive = typeof payload.isActive === 'boolean' ? payload.isActive : current.isActive;

    const batch = writeBatch(db);
    batch.update(accRef, {
      displayName: nextDisplayName,
      role: nextRole,
      isActive: nextIsActive,
      updatedAt: serverTimestamp(),
    });

    if (nextRole === 'admin' && current.role !== 'admin') {
      batch.set(doc(db, 'appAdmins', id), {
        uid: id,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else if (nextRole === 'user' && current.role === 'admin' && id !== adminUid) {
      batch.delete(doc(db, 'appAdmins', id));
    }

    await batch.commit();
    return {
      user: {
        ...current,
        displayName: nextDisplayName,
        role: nextRole,
        isActive: nextIsActive,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAdminUserApi(_token: string, id: string): Promise<{ ok: boolean }> {
  const adminUid = requireActiveUid();
  if (id === adminUid) {
    throw new Error('Não pode remover a sua própria conta enquanto está autenticado.');
  }
  const path = `accounts/${id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'accounts', id));
    batch.delete(doc(db, 'appAdmins', id));
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateAdminCredentialsApi(
  _token: string,
  payload: {
    currentPassword: string;
    newPassword?: string;
    displayName?: string;
  },
): Promise<{ token: string; user: AuthUser }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) {
    throw new Error('Sessão expirada. Inicie sessão novamente.');
  }
  try {
    const credential = EmailAuthProvider.credential(fbUser.email, payload.currentPassword);
    await reauthenticateWithCredential(fbUser, credential);
    if (payload.newPassword) {
      if (payload.newPassword.length < 6) {
        throw new Error('A nova palavra-passe deve ter pelo menos 6 caracteres.');
      }
      await updatePassword(fbUser, payload.newPassword);
    }
  } catch (error) {
    throw mapFirebaseAuthError(error, 'password');
  }

  const accRef = doc(db, 'accounts', fbUser.uid);
  const path = `accounts/${fbUser.uid}`;
  try {
    const snap = await getDoc(accRef);
    if (!snap.exists()) {
      throw new Error('Perfil de administrador não encontrado.');
    }
    const current = docToAccountData(fbUser.uid, snap.data()).user;
    const nextDisplayName =
      clampString(payload.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || current.displayName;
    await updateDoc(accRef, {
      displayName: nextDisplayName,
      updatedAt: serverTimestamp(),
    });
    return {
      token: fbUser.uid,
      user: {
        ...current,
        displayName: nextDisplayName,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAppConfigApi(
  _token: string,
  config: AppConfig,
): Promise<{ appConfig: AppConfig }> {
  const uid = requireActiveUid();
  const clean = sanitizeAppConfig(config, uid);
  const path = 'appSettings/global';
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'appSettings', 'global'),
      {
        ...clean,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    batch.update(doc(db, 'appMeta', 'setup'), {
      appName: clean.appName,
      appSubtitle: clean.appSubtitle,
      environmentTheme: clean.environmentTheme,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      appConfig: {
        ...clean,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
