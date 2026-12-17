import {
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
import type {
  AuthSessionResponse,
  AuthStatusResponse,
  ObligationDraftInput,
  VehicleDraftInput,
  VehicleExpenseDraftInput,
  WorkspaceResponse,
} from './apiClient';

interface StoredAccount {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

interface LocalStoreData {
  appConfig: AppConfig;
  accounts: StoredAccount[];
  settingsByUser: Record<string, UserPlanSettings>;
  obligations: Obligation[];
  payments: PaymentRecord[];
  vehicles: Vehicle[];
  vehicleExpenses: VehicleExpense[];
}

const STORAGE_KEY = 'gp_standalone_store_v1';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{2,40}$/;
const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const VALID_CATEGORIES: ObligationCategory[] = ['cards', 'gym', 'telecom', 'financing', 'other'];
const VALID_KINDS: ObligationKind[] = ['installment', 'card_debt', 'recurring'];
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

// Session tokens stay strictly in memory so every startup shows the LoginScreen first
const activeTokens = new Map<string, { userId: string; tokenVersion: number; expiresAt: number }>();

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function makeId(prefix: string): string {
  const uuid =
    typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID().replace(/-/g, '')
      : randomHex(16);
  return `${prefix}_${uuid}`;
}

function bytesToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashPassword(password: string, existingSalt?: string): Promise<{ salt: string; hash: string }> {
  const salt = existingSalt || randomHex(16);
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(salt) as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return { salt, hash: bytesToHex(derived) };
}

async function verifyPassword(password: string, salt: string, expectedHash: string): Promise<boolean> {
  const { hash } = await hashPassword(password, salt);
  return timingSafeEqualHex(hash, expectedHash);
}

function defaultAppConfig(): AppConfig {
  return {
    ...DEFAULT_APP_CONFIG,
    updatedBy: 'system',
    updatedAt: new Date().toISOString(),
  };
}

function readLocalStore(): LocalStoreData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial: LocalStoreData = {
        appConfig: defaultAppConfig(),
        accounts: [],
        settingsByUser: {},
        obligations: [],
        payments: [],
        vehicles: [],
        vehicleExpenses: [],
      };
      writeLocalStore(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      appConfig: {
        ...defaultAppConfig(),
        ...(parsed.appConfig ?? {}),
        environmentTheme: VALID_THEMES.includes(parsed.appConfig?.environmentTheme as EnvironmentTheme)
          ? (parsed.appConfig!.environmentTheme as EnvironmentTheme)
          : 'executive',
      },
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      settingsByUser: parsed.settingsByUser ?? {},
      obligations: Array.isArray(parsed.obligations) ? parsed.obligations : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
      vehicleExpenses: Array.isArray(parsed.vehicleExpenses)
        ? parsed.vehicleExpenses.map((ve) => ({
            ...ve,
            downPayment: typeof ve.downPayment === 'number' && Number.isFinite(ve.downPayment) ? ve.downPayment : 0,
            totalInstallments:
              typeof ve.totalInstallments === 'number' && Number.isFinite(ve.totalInstallments)
                ? ve.totalInstallments
                : 0,
            paidInstallments:
              typeof ve.paidInstallments === 'number' && Number.isFinite(ve.paidInstallments)
                ? ve.paidInstallments
                : 0,
          }))
        : [],
    };
  } catch {
    return {
      appConfig: defaultAppConfig(),
      accounts: [],
      settingsByUser: {},
      obligations: [],
      payments: [],
      vehicles: [],
      vehicleExpenses: [],
    };
  }
}

function writeLocalStore(data: LocalStoreData): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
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

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function addMonthsISO(baseISO: string, monthsToAdd: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const first = new Date(y, m - 1 + monthsToAdd, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const clamped = Math.min(d, lastDay);
  const res = new Date(first.getFullYear(), first.getMonth(), clamped);
  return `${res.getFullYear()}-${String(res.getMonth() + 1).padStart(2, '0')}-${String(res.getDate()).padStart(2, '0')}`;
}

function toPublicAccount(account: StoredAccount): AuthUser {
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    isActive: account.isActive,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

function getOrCreateUserSettings(store: LocalStoreData, userId: string): UserPlanSettings {
  if (!store.settingsByUser[userId]) {
    store.settingsByUser[userId] = {
      ownerId: userId,
      monthlyBudget: store.appConfig.defaultMonthlyBudget,
      payoffStrategy: store.appConfig.defaultPayoffStrategy,
      defaultAlertDays: store.appConfig.defaultAlertDays,
      currency: store.appConfig.defaultCurrency,
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store);
  }
  return store.settingsByUser[userId];
}

function issueToken(account: StoredAccount): string {
  const token = `loc_${randomHex(24)}`;
  activeTokens.set(token, {
    userId: account.id,
    tokenVersion: account.tokenVersion,
    expiresAt: Date.now() + TOKEN_TTL_MS,
  });
  return token;
}

function requireAuth(store: LocalStoreData, token: string): StoredAccount {
  const claims = activeTokens.get(token);
  if (!claims || Date.now() > claims.expiresAt) {
    activeTokens.delete(token);
    throw new Error('Sessão expirada ou inválida. Inicie sessão novamente.');
  }
  const account = store.accounts.find((a) => a.id === claims.userId);
  if (!account || account.tokenVersion !== claims.tokenVersion || !account.isActive) {
    throw new Error('Conta inativa ou sessão revogada.');
  }
  return account;
}

function requireAdmin(account: StoredAccount): void {
  if (account.role !== 'admin') {
    throw new Error('Acesso reservado a administradores.');
  }
}

async function ensureDefaultAdmin(store: LocalStoreData): Promise<LocalStoreData> {
  const hasAdmin = store.accounts.some((a) => a.role === 'admin');
  if (hasAdmin) return store;

  const now = new Date().toISOString();
  const { salt, hash } = await hashPassword('123456');
  const adminAcc: StoredAccount = {
    id: makeId('usr'),
    username: 'Admin',
    usernameLower: 'admin',
    displayName: 'Administrador',
    role: 'admin',
    isActive: true,
    passwordSalt: salt,
    passwordHash: hash,
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
  };

  store.accounts.push(adminAcc);
  store.settingsByUser[adminAcc.id] = {
    ownerId: adminAcc.id,
    monthlyBudget: store.appConfig.defaultMonthlyBudget,
    payoffStrategy: store.appConfig.defaultPayoffStrategy,
    defaultAlertDays: store.appConfig.defaultAlertDays,
    currency: store.appConfig.defaultCurrency,
    updatedAt: now,
  };
  writeLocalStore(store);
  return store;
}

export const localFallbackStore = {
  async getAuthStatus(): Promise<AuthStatusResponse> {
    const store = await ensureDefaultAdmin(readLocalStore());
    return {
      needsAdminSetup: false,
      appName: store.appConfig.appName,
      appSubtitle: store.appConfig.appSubtitle,
      environmentTheme: store.appConfig.environmentTheme,
    };
  },

  async bootstrapAdmin(payload: {
    username: string;
    password: string;
    displayName?: string;
  }): Promise<AuthSessionResponse> {
    const store = readLocalStore();
    if (store.accounts.some((a) => a.role === 'admin')) {
      throw new Error('O administrador inicial já foi configurado.');
    }
    const username = clampString(payload.username || 'Admin', 40);
    const password = typeof payload.password === 'string' ? payload.password : '';
    const displayName = clampString(payload.displayName || 'Administrador', 80);

    if (!USERNAME_REGEX.test(username)) {
      throw new Error('Nome de utilizador inválido (2-40 caracteres alfanuméricos, _ . -).');
    }
    if (password.length < 4 || password.length > 100) {
      throw new Error('A palavra-passe deve ter entre 4 e 100 caracteres.');
    }

    const now = new Date().toISOString();
    const { salt, hash } = await hashPassword(password);
    const adminAcc: StoredAccount = {
      id: makeId('usr'),
      username,
      usernameLower: username.toLowerCase(),
      displayName: displayName || 'Administrador',
      role: 'admin',
      isActive: true,
      passwordSalt: salt,
      passwordHash: hash,
      tokenVersion: 1,
      createdAt: now,
      updatedAt: now,
    };

    store.accounts.push(adminAcc);
    const settings = getOrCreateUserSettings(store, adminAcc.id);
    writeLocalStore(store);

    return {
      token: issueToken(adminAcc),
      user: toPublicAccount(adminAcc),
      appConfig: store.appConfig,
      settings,
    };
  },

  async login(payload: { username: string; password: string }): Promise<AuthSessionResponse> {
    const store = await ensureDefaultAdmin(readLocalStore());
    const username = clampString(payload.username, 40).toLowerCase();
    const password = typeof payload.password === 'string' ? payload.password : '';

    if (!username || !password) {
      throw new Error('Introduza o utilizador e a palavra-passe.');
    }

    const account = store.accounts.find((a) => a.usernameLower === username);
    if (!account || !(await verifyPassword(password, account.passwordSalt, account.passwordHash))) {
      throw new Error('Utilizador ou palavra-passe incorretos.');
    }

    if (!account.isActive) {
      throw new Error('Esta conta foi desativada pelo administrador.');
    }

    const settings = getOrCreateUserSettings(store, account.id);
    return {
      token: issueToken(account),
      user: toPublicAccount(account),
      appConfig: store.appConfig,
      settings,
    };
  },

  getWorkspace(token: string): WorkspaceResponse {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const settings = getOrCreateUserSettings(store, user.id);
    const obligations = store.obligations
      .filter((o) => o.ownerId === user.id)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    const payments = store.payments
      .filter((p) => p.ownerId === user.id)
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
    const vehicles = store.vehicles
      .filter((v) => v.ownerId === user.id)
      .sort((a, b) => a.name.localeCompare(b.name));
    const vehicleExpenses = store.vehicleExpenses
      .filter((ve) => ve.ownerId === user.id)
      .sort((a, b) => b.date.localeCompare(a.date));

    return {
      user: toPublicAccount(user),
      appConfig: store.appConfig,
      settings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    };
  },

  restoreWorkspace(
    token: string,
    payload: {
      settings?: Partial<UserPlanSettings>;
      obligations?: Partial<Obligation>[];
      payments?: Partial<PaymentRecord>[];
      vehicles?: Partial<Vehicle>[];
      vehicleExpenses?: Partial<VehicleExpense>[];
      overwriteSettings?: boolean;
      mergeNewer?: boolean;
    },
  ): {
    restored: { obligations: number; payments: number; vehicles: number; vehicleExpenses: number };
    workspace: WorkspaceResponse;
  } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const userId = user.id;
    const now = new Date().toISOString();
    const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
    const mergeNewer = payload.mergeNewer === true;
    const parseIsoMs = (val: unknown): number => {
      if (typeof val !== 'string' || !val) return 0;
      const ms = Date.parse(val);
      return Number.isFinite(ms) ? ms : 0;
    };

    const hadNoData =
      !store.obligations.some((o) => o.ownerId === userId) &&
      !store.payments.some((p) => p.ownerId === userId) &&
      !store.vehicles.some((v) => v.ownerId === userId) &&
      !store.vehicleExpenses.some((ve) => ve.ownerId === userId);

    const existingObMap = new Map<string, Obligation>(
      store.obligations.filter((o) => o.ownerId === userId).map((o) => [o.id, o]),
    );
    const existingPayIds = new Set(
      store.payments.filter((p) => p.ownerId === userId).map((p) => p.id),
    );
    const existingVehMap = new Map<string, Vehicle>(
      store.vehicles.filter((v) => v.ownerId === userId).map((v) => [v.id, v]),
    );
    const existingVExpMap = new Map<string, VehicleExpense>(
      store.vehicleExpenses.filter((ve) => ve.ownerId === userId).map((ve) => [ve.id, ve]),
    );

    let addedObligations = 0;
    let addedPayments = 0;
    let addedVehicles = 0;
    let addedVehicleExpenses = 0;

    for (const raw of (payload.obligations ?? []).slice(0, 1000)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawId =
        typeof raw.id === 'string' && SAFE_ID_REGEX.test(raw.id) ? raw.id : makeId('ob');
      const existingOb = existingObMap.get(rawId);
      const title = clampString(raw.title, 100);
      if (!title) continue;
      const incomingUpdatedAt =
        typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now;

      if (existingOb) {
        if (!mergeNewer) continue;
        if (parseIsoMs(incomingUpdatedAt) <= parseIsoMs(existingOb.updatedAt)) continue;
        existingOb.title = title;
        existingOb.provider = clampString(raw.provider, 80);
        existingOb.category = VALID_CATEGORIES.includes(raw.category as ObligationCategory)
          ? (raw.category as ObligationCategory)
          : existingOb.category;
        existingOb.kind = VALID_KINDS.includes(raw.kind as ObligationKind)
          ? (raw.kind as ObligationKind)
          : existingOb.kind;
        existingOb.installmentAmount = clampNumber(raw.installmentAmount, 0.01, 10000000);
        existingOb.totalAmount = clampNumber(raw.totalAmount, 0, 100000000);
        existingOb.remainingAmount = clampNumber(raw.remainingAmount, 0, 100000000);
        existingOb.totalInstallments = Math.round(clampNumber(raw.totalInstallments, 0, 600));
        existingOb.paidInstallments = Math.round(clampNumber(raw.paidInstallments, 0, 600));
        existingOb.interestRateMonthly = clampNumber(raw.interestRateMonthly, 0, 100);
        existingOb.nextDueDate =
          typeof raw.nextDueDate === 'string' && DATE_REGEX.test(raw.nextDueDate)
            ? raw.nextDueDate
            : existingOb.nextDueDate;
        existingOb.alertDaysBefore = Math.round(clampNumber(raw.alertDaysBefore, 0, 60));
        existingOb.status = VALID_STATUSES.includes(raw.status as ObligationStatus)
          ? (raw.status as ObligationStatus)
          : existingOb.status;
        existingOb.notes = clampString(raw.notes, 300);
        existingOb.updatedAt = incomingUpdatedAt;
        addedObligations += 1;
        continue;
      }

      const ob: Obligation = {
        id: rawId,
        ownerId: userId,
        title,
        provider: clampString(raw.provider, 80),
        category: VALID_CATEGORIES.includes(raw.category as ObligationCategory)
          ? (raw.category as ObligationCategory)
          : 'cards',
        kind: VALID_KINDS.includes(raw.kind as ObligationKind)
          ? (raw.kind as ObligationKind)
          : 'installment',
        installmentAmount: clampNumber(raw.installmentAmount, 0.01, 10000000),
        totalAmount: clampNumber(raw.totalAmount, 0, 100000000),
        remainingAmount: clampNumber(raw.remainingAmount, 0, 100000000),
        totalInstallments: Math.round(clampNumber(raw.totalInstallments, 0, 600)),
        paidInstallments: Math.round(clampNumber(raw.paidInstallments, 0, 600)),
        interestRateMonthly: clampNumber(raw.interestRateMonthly, 0, 100),
        nextDueDate:
          typeof raw.nextDueDate === 'string' && DATE_REGEX.test(raw.nextDueDate)
            ? raw.nextDueDate
            : todayISO(),
        alertDaysBefore: Math.round(clampNumber(raw.alertDaysBefore, 0, 60)),
        status: VALID_STATUSES.includes(raw.status as ObligationStatus)
          ? (raw.status as ObligationStatus)
          : 'active',
        notes: clampString(raw.notes, 300),
        createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
        updatedAt: incomingUpdatedAt,
      };
      store.obligations.push(ob);
      existingObMap.set(ob.id, ob);
      addedObligations += 1;
    }

    for (const raw of (payload.payments ?? []).slice(0, 2000)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawId =
        typeof raw.id === 'string' && SAFE_ID_REGEX.test(raw.id) ? raw.id : makeId('pay');
      if (existingPayIds.has(rawId)) continue;
      const obligationId = clampString(raw.obligationId, 128);
      const obligationTitle = clampString(raw.obligationTitle, 100);
      if (!obligationId || !obligationTitle) continue;
      const payment: PaymentRecord = {
        id: rawId,
        ownerId: userId,
        obligationId,
        obligationTitle,
        category: VALID_CATEGORIES.includes(raw.category as ObligationCategory)
          ? (raw.category as ObligationCategory)
          : 'other',
        amount: clampNumber(raw.amount, 0.01, 10000000),
        paidDate:
          typeof raw.paidDate === 'string' && DATE_REGEX.test(raw.paidDate)
            ? raw.paidDate
            : todayISO(),
        installmentNumber: Math.round(clampNumber(raw.installmentNumber, 0, 600)),
        note: clampString(raw.note, 200),
        createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
      };
      store.payments.push(payment);
      existingPayIds.add(payment.id);
      addedPayments += 1;
    }

    for (const raw of (payload.vehicles ?? []).slice(0, 500)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawId =
        typeof raw.id === 'string' && SAFE_ID_REGEX.test(raw.id) ? raw.id : makeId('veh');
      const existingVeh = existingVehMap.get(rawId);
      const name = clampString(raw.name, 80);
      if (!name) continue;
      const rawYear = Number(raw.year);
      const year =
        Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
      const incomingUpdatedAt =
        typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now;

      if (existingVeh) {
        if (!mergeNewer) continue;
        if (parseIsoMs(incomingUpdatedAt) <= parseIsoMs(existingVeh.updatedAt)) continue;
        existingVeh.name = name;
        existingVeh.plate = clampString(raw.plate, 20).toUpperCase();
        existingVeh.year = year;
        existingVeh.notes = clampString(raw.notes, 300);
        existingVeh.updatedAt = incomingUpdatedAt;
        addedVehicles += 1;
        continue;
      }

      const vehicle: Vehicle = {
        id: rawId,
        ownerId: userId,
        name,
        plate: clampString(raw.plate, 20).toUpperCase(),
        year,
        notes: clampString(raw.notes, 300),
        createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
        updatedAt: incomingUpdatedAt,
      };
      store.vehicles.push(vehicle);
      existingVehMap.set(vehicle.id, vehicle);
      addedVehicles += 1;
    }

    for (const raw of (payload.vehicleExpenses ?? []).slice(0, 2000)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawId =
        typeof raw.id === 'string' && SAFE_ID_REGEX.test(raw.id) ? raw.id : makeId('vexp');
      const existingVExp = existingVExpMap.get(rawId);
      const vehicleId = clampString(raw.vehicleId, 128);
      if (!vehicleId || !existingVehMap.has(vehicleId)) continue;
      const title = clampString(raw.title, 100);
      if (!title) continue;
      const category: VehicleExpenseCategory = VALID_VEHICLE_CATEGORIES.includes(
        raw.category as VehicleExpenseCategory,
      )
        ? (raw.category as VehicleExpenseCategory)
        : 'other';
      const isInstallment = category === 'installment';
      const downPayment = isInstallment ? clampNumber(raw.downPayment, 0, 100000000) : 0;
      const totalInstallments = isInstallment
        ? Math.round(clampNumber(raw.totalInstallments, 0, 600))
        : 0;
      const paidInstallments = isInstallment
        ? Math.round(
            clampNumber(
              raw.paidInstallments,
              0,
              totalInstallments > 0 ? totalInstallments : 600,
            ),
          )
        : 0;
      const isPaid =
        isInstallment && totalInstallments > 0
          ? paidInstallments >= totalInstallments
          : raw.isPaid !== false;
      const incomingUpdatedAt =
        typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now;

      if (existingVExp) {
        if (!mergeNewer) continue;
        if (parseIsoMs(incomingUpdatedAt) <= parseIsoMs(existingVExp.updatedAt)) continue;
        existingVExp.vehicleId = vehicleId;
        existingVExp.category = category;
        existingVExp.title = title;
        existingVExp.provider = clampString(raw.provider, 80);
        existingVExp.amount = clampNumber(raw.amount, 0.01, 10000000);
        existingVExp.date =
          typeof raw.date === 'string' && DATE_REGEX.test(raw.date) ? raw.date : existingVExp.date;
        existingVExp.dueDate =
          typeof raw.dueDate === 'string' && DATE_REGEX.test(raw.dueDate) ? raw.dueDate : '';
        existingVExp.isPaid = isPaid;
        existingVExp.odometerKm = Math.round(clampNumber(raw.odometerKm, 0, 5000000));
        existingVExp.downPayment = downPayment;
        existingVExp.totalInstallments = totalInstallments;
        existingVExp.paidInstallments = paidInstallments;
        existingVExp.notes = clampString(raw.notes, 300);
        existingVExp.updatedAt = incomingUpdatedAt;
        addedVehicleExpenses += 1;
        continue;
      }

      const expense: VehicleExpense = {
        id: rawId,
        ownerId: userId,
        vehicleId,
        category,
        title,
        provider: clampString(raw.provider, 80),
        amount: clampNumber(raw.amount, 0.01, 10000000),
        date:
          typeof raw.date === 'string' && DATE_REGEX.test(raw.date) ? raw.date : todayISO(),
        dueDate:
          typeof raw.dueDate === 'string' && DATE_REGEX.test(raw.dueDate) ? raw.dueDate : '',
        isPaid,
        odometerKm: Math.round(clampNumber(raw.odometerKm, 0, 5000000)),
        downPayment,
        totalInstallments,
        paidInstallments,
        notes: clampString(raw.notes, 300),
        createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
        updatedAt: incomingUpdatedAt,
      };
      store.vehicleExpenses.push(expense);
      existingVExpMap.set(expense.id, expense);
      addedVehicleExpenses += 1;
    }

    let settings = getOrCreateUserSettings(store, userId);
    const shouldMergeSettings =
      Boolean(payload.settings) &&
      (hadNoData ||
        payload.overwriteSettings === true ||
        (mergeNewer &&
          parseIsoMs(payload.settings?.updatedAt) > parseIsoMs(settings.updatedAt)));
    if (shouldMergeSettings && payload.settings) {
      settings = {
        ownerId: userId,
        monthlyBudget: clampNumber(
          payload.settings.monthlyBudget ?? settings.monthlyBudget,
          0,
          10000000,
        ),
        payoffStrategy: VALID_STRATEGIES.includes(
          payload.settings.payoffStrategy as PayoffStrategy,
        )
          ? (payload.settings.payoffStrategy as PayoffStrategy)
          : settings.payoffStrategy,
        defaultAlertDays: Math.round(
          clampNumber(payload.settings.defaultAlertDays ?? settings.defaultAlertDays, 0, 60),
        ),
        currency: VALID_CURRENCIES.includes(payload.settings.currency as CurrencyCode)
          ? (payload.settings.currency as CurrencyCode)
          : settings.currency,
        updatedAt:
          typeof payload.settings.updatedAt === 'string' && payload.settings.updatedAt
            ? payload.settings.updatedAt
            : now,
      };
      store.settingsByUser[userId] = settings;
    }

    writeLocalStore(store);

    return {
      restored: {
        obligations: addedObligations,
        payments: addedPayments,
        vehicles: addedVehicles,
        vehicleExpenses: addedVehicleExpenses,
      },
      workspace: {
        user: toPublicAccount(user),
        appConfig: store.appConfig,
        settings,
        obligations: store.obligations
          .filter((o) => o.ownerId === userId)
          .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
        payments: store.payments
          .filter((p) => p.ownerId === userId)
          .sort((a, b) => b.paidDate.localeCompare(a.paidDate)),
        vehicles: store.vehicles
          .filter((v) => v.ownerId === userId)
          .sort((a, b) => a.name.localeCompare(b.name)),
        vehicleExpenses: store.vehicleExpenses
          .filter((ve) => ve.ownerId === userId)
          .sort((a, b) => b.date.localeCompare(a.date)),
      },
    };
  },

  async changePassword(
    token: string,
    payload: { currentPassword: string; newPassword: string },
  ): Promise<{ token: string; user: AuthUser }> {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    if (payload.newPassword.length < 4 || payload.newPassword.length > 100) {
      throw new Error('A nova palavra-passe deve ter entre 4 e 100 caracteres.');
    }
    const account = store.accounts.find((a) => a.id === caller.id);
    if (!account || !(await verifyPassword(payload.currentPassword, account.passwordSalt, account.passwordHash))) {
      throw new Error('Palavra-passe atual incorreta.');
    }
    const { salt, hash } = await hashPassword(payload.newPassword);
    account.passwordSalt = salt;
    account.passwordHash = hash;
    account.tokenVersion += 1;
    account.updatedAt = new Date().toISOString();
    writeLocalStore(store);

    return { token: issueToken(account), user: toPublicAccount(account) };
  },

  saveSettings(
    token: string,
    updates: {
      monthlyBudget: number;
      payoffStrategy: PayoffStrategy;
      defaultAlertDays: number;
      currency: CurrencyCode;
    },
  ): { settings: UserPlanSettings } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const current = getOrCreateUserSettings(store, user.id);

    const updated: UserPlanSettings = {
      ownerId: user.id,
      monthlyBudget: clampNumber(updates.monthlyBudget, 0, 10000000),
      payoffStrategy: VALID_STRATEGIES.includes(updates.payoffStrategy)
        ? updates.payoffStrategy
        : current.payoffStrategy,
      defaultAlertDays: Math.round(clampNumber(updates.defaultAlertDays, 0, 60)),
      currency: VALID_CURRENCIES.includes(updates.currency) ? updates.currency : current.currency,
      updatedAt: new Date().toISOString(),
    };

    store.settingsByUser[user.id] = updated;
    writeLocalStore(store);
    return { settings: updated };
  },

  createObligation(token: string, draft: ObligationDraftInput): { obligation: Obligation } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const now = new Date().toISOString();

    const title = clampString(draft.title, 100);
    if (!title) {
      throw new Error('Indique o nome do compromisso.');
    }

    const ob: Obligation = {
      id: makeId('ob'),
      ownerId: user.id,
      title,
      provider: clampString(draft.provider, 80),
      category: VALID_CATEGORIES.includes(draft.category) ? draft.category : 'cards',
      kind: VALID_KINDS.includes(draft.kind) ? draft.kind : 'installment',
      installmentAmount: clampNumber(draft.installmentAmount, 0.01, 10000000),
      totalAmount: clampNumber(draft.totalAmount, 0, 100000000),
      remainingAmount: clampNumber(draft.remainingAmount, 0, 100000000),
      totalInstallments: Math.round(clampNumber(draft.totalInstallments, 0, 600)),
      paidInstallments: Math.round(clampNumber(draft.paidInstallments, 0, 600)),
      interestRateMonthly: clampNumber(draft.interestRateMonthly, 0, 100),
      nextDueDate: DATE_REGEX.test(draft.nextDueDate) ? draft.nextDueDate : todayISO(),
      alertDaysBefore: Math.round(clampNumber(draft.alertDaysBefore, 0, 60)),
      status: VALID_STATUSES.includes(draft.status) ? draft.status : 'active',
      notes: clampString(draft.notes, 300),
      createdAt: now,
      updatedAt: now,
    };

    store.obligations.push(ob);
    writeLocalStore(store);
    return { obligation: ob };
  },

  updateObligation(token: string, id: string, draft: ObligationDraftInput): { obligation: Obligation } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const ob = store.obligations.find((o) => o.id === id && o.ownerId === user.id);
    if (!ob) {
      throw new Error('Compromisso não encontrado.');
    }
    if (ob.status === 'paid_off') {
      throw new Error('Compromisso já quitado não pode ser alterado.');
    }
    const title = clampString(draft.title, 100);
    if (!title) {
      throw new Error('Indique o nome do compromisso.');
    }

    ob.title = title;
    ob.provider = clampString(draft.provider, 80);
    ob.category = VALID_CATEGORIES.includes(draft.category) ? draft.category : ob.category;
    ob.kind = VALID_KINDS.includes(draft.kind) ? draft.kind : ob.kind;
    ob.installmentAmount = clampNumber(draft.installmentAmount, 0.01, 10000000);
    ob.totalAmount = clampNumber(draft.totalAmount, 0, 100000000);
    ob.remainingAmount = clampNumber(draft.remainingAmount, 0, 100000000);
    ob.totalInstallments = Math.round(clampNumber(draft.totalInstallments, 0, 600));
    ob.paidInstallments = Math.round(clampNumber(draft.paidInstallments, 0, 600));
    ob.interestRateMonthly = clampNumber(draft.interestRateMonthly, 0, 100);
    ob.nextDueDate = DATE_REGEX.test(draft.nextDueDate) ? draft.nextDueDate : ob.nextDueDate;
    ob.alertDaysBefore = Math.round(clampNumber(draft.alertDaysBefore, 0, 60));
    ob.status = VALID_STATUSES.includes(draft.status) ? draft.status : ob.status;
    ob.notes = clampString(draft.notes, 300);
    ob.updatedAt = new Date().toISOString();

    writeLocalStore(store);
    return { obligation: ob };
  },

  deleteObligation(token: string, id: string): { ok: boolean } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const prevLen = store.obligations.length;
    store.obligations = store.obligations.filter((o) => !(o.id === id && o.ownerId === user.id));
    if (store.obligations.length === prevLen) {
      throw new Error('Compromisso não encontrado.');
    }
    writeLocalStore(store);
    return { ok: true };
  },

  payObligation(
    token: string,
    id: string,
    options: {
      amount: number;
      paidDate: string;
      note: string;
      advanceDueDate: boolean;
      installmentsCount?: number;
    },
  ): { obligation: Obligation; payment: PaymentRecord } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const ob = store.obligations.find((o) => o.id === id && o.ownerId === user.id);
    if (!ob) {
      throw new Error('Compromisso não encontrado.');
    }
    if (ob.status === 'paid_off') {
      throw new Error('Este compromisso já foi quitado.');
    }

    const amount = clampNumber(options.amount, 0.01, 10000000);
    const paidDate = DATE_REGEX.test(options.paidDate) ? options.paidDate : todayISO();
    const note = clampString(options.note, 200);
    const installmentsCount =
      typeof options.installmentsCount === 'number' && Number.isFinite(options.installmentsCount)
        ? Math.round(clampNumber(options.installmentsCount, 0, 600))
        : 1;
    const now = new Date().toISOString();

    if (installmentsCount > 0) {
      ob.paidInstallments = Math.min(
        ob.totalInstallments > 0 ? ob.totalInstallments : 600,
        ob.paidInstallments + installmentsCount,
      );
      if (options.advanceDueDate) {
        ob.nextDueDate = addMonthsISO(ob.nextDueDate, installmentsCount);
      }
    } else if (options.advanceDueDate) {
      ob.nextDueDate = addMonthsISO(ob.nextDueDate, 1);
    }

    if (ob.kind === 'recurring') {
      ob.remainingAmount = ob.installmentAmount;
      ob.status = 'active';
    } else if (ob.kind === 'installment') {
      ob.remainingAmount = Math.max(0, Number((ob.remainingAmount - amount).toFixed(2)));
      const reachedAll = ob.totalInstallments > 0 && ob.paidInstallments >= ob.totalInstallments;
      if (ob.remainingAmount <= 0.01 || (reachedAll && ob.remainingAmount <= 0.5)) {
        ob.remainingAmount = 0;
        ob.status = 'paid_off';
      }
    } else {
      ob.remainingAmount = Math.max(0, Number((ob.remainingAmount - amount).toFixed(2)));
      const reachedAll = ob.totalInstallments > 0 && ob.paidInstallments >= ob.totalInstallments;
      if (ob.remainingAmount <= 0.01 || (reachedAll && ob.remainingAmount <= 0.5)) {
        ob.remainingAmount = 0;
        ob.status = 'paid_off';
      }
    }
    ob.updatedAt = now;

    const payment: PaymentRecord = {
      id: makeId('pay'),
      ownerId: user.id,
      obligationId: ob.id,
      obligationTitle: ob.title,
      category: ob.category,
      amount,
      paidDate,
      installmentNumber:
        installmentsCount === 0 || (ob.kind === 'card_debt' && ob.totalInstallments === 0)
          ? 0
          : ob.paidInstallments,
      note,
      createdAt: now,
    };

    store.payments.push(payment);
    writeLocalStore(store);
    return { obligation: ob, payment };
  },

  seedSamples(token: string): { obligations: Obligation[] } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    if (!store.appConfig.allowSampleDataButton) {
      throw new Error('Exemplos iniciais desativados pelo administrador.');
    }
    const today = todayISO();
    const now = new Date().toISOString();

    const samples: Omit<Obligation, 'id' | 'createdAt' | 'updatedAt'>[] = [
      {
        ownerId: user.id,
        title: 'Cartão Visa Gold',
        provider: 'Millennium BCP',
        category: 'cards',
        kind: 'card_debt',
        installmentAmount: 145,
        totalAmount: 1850,
        remainingAmount: 1420,
        totalInstallments: 0,
        paidInstallments: 3,
        interestRateMonthly: 1.9,
        nextDueDate: addDaysISO(today, 2),
        alertDaysBefore: 5,
        status: 'active',
        notes: 'Fatura parcelada e saldo rotativo a amortizar com prioridade.',
      },
      {
        ownerId: user.id,
        title: 'Cartão Universo 12x',
        provider: 'Banco CTT / Universo',
        category: 'cards',
        kind: 'installment',
        installmentAmount: 78.5,
        totalAmount: 942,
        remainingAmount: 549.5,
        totalInstallments: 12,
        paidInstallments: 5,
        interestRateMonthly: 0.8,
        nextDueDate: addDaysISO(today, 9),
        alertDaysBefore: 5,
        status: 'active',
        notes: 'Compra de eletrodoméstico parcelada no cartão.',
      },
      {
        ownerId: user.id,
        title: 'Mensalidade Ginásio Premium',
        provider: 'Solinca Health & Fitness',
        category: 'gym',
        kind: 'recurring',
        installmentAmount: 49.9,
        totalAmount: 49.9,
        remainingAmount: 49.9,
        totalInstallments: 0,
        paidInstallments: 8,
        interestRateMonthly: 0,
        nextDueDate: addDaysISO(today, -1),
        alertDaysBefore: 5,
        status: 'active',
        notes: 'Débito mensal de acesso livre + aulas de grupo.',
      },
      {
        ownerId: user.id,
        title: 'Pacote Fibra 1Gbps + Telemóvel',
        provider: 'NOS Telecomunicações',
        category: 'telecom',
        kind: 'recurring',
        installmentAmount: 62.4,
        totalAmount: 62.4,
        remainingAmount: 62.4,
        totalInstallments: 0,
        paidInstallments: 11,
        interestRateMonthly: 0,
        nextDueDate: addDaysISO(today, 4),
        alertDaysBefore: 5,
        status: 'active',
        notes: 'Internet casa, TV e dois cartões móveis.',
      },
      {
        ownerId: user.id,
        title: 'Financiamento Portátil Trabalho',
        provider: 'Cofidis Portugal',
        category: 'financing',
        kind: 'installment',
        installmentAmount: 95,
        totalAmount: 1710,
        remainingAmount: 760,
        totalInstallments: 18,
        paidInstallments: 10,
        interestRateMonthly: 1.1,
        nextDueDate: addDaysISO(today, 14),
        alertDaysBefore: 7,
        status: 'active',
        notes: 'Prestação mensal fixa até agosto.',
      },
      {
        ownerId: user.id,
        title: 'Seguro Automóvel Anual (4x)',
        provider: 'Fidelidade Seguros',
        category: 'other',
        kind: 'installment',
        installmentAmount: 112,
        totalAmount: 448,
        remainingAmount: 224,
        totalInstallments: 4,
        paidInstallments: 2,
        interestRateMonthly: 0,
        nextDueDate: addDaysISO(today, 21),
        alertDaysBefore: 7,
        status: 'active',
        notes: 'Pagamento trimestral em 4 prestações sem juros.',
      },
    ];

    const created: Obligation[] = samples.map((s) => ({
      ...s,
      id: makeId('ob'),
      createdAt: now,
      updatedAt: now,
    }));

    store.obligations.push(...created);
    writeLocalStore(store);
    return { obligations: created };
  },

  deletePayment(token: string, id: string): { ok: boolean } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const prevLen = store.payments.length;
    store.payments = store.payments.filter((p) => !(p.id === id && p.ownerId === user.id));
    if (store.payments.length === prevLen) {
      throw new Error('Registo de pagamento não encontrado.');
    }
    writeLocalStore(store);
    return { ok: true };
  },

  createVehicle(token: string, draft: VehicleDraftInput): { vehicle: Vehicle } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const name = clampString(draft.name, 80);
    if (!name) {
      throw new Error('Indique a marca/modelo do veículo.');
    }
    const rawYear = Number(draft.year);
    const year = Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
    const now = new Date().toISOString();

    const vehicle: Vehicle = {
      id: makeId('veh'),
      ownerId: user.id,
      name,
      plate: clampString(draft.plate, 20).toUpperCase(),
      year,
      notes: clampString(draft.notes, 300),
      createdAt: now,
      updatedAt: now,
    };

    store.vehicles.push(vehicle);
    writeLocalStore(store);
    return { vehicle };
  },

  updateVehicle(token: string, id: string, draft: VehicleDraftInput): { vehicle: Vehicle } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const vehicle = store.vehicles.find((v) => v.id === id && v.ownerId === user.id);
    if (!vehicle) {
      throw new Error('Veículo não encontrado.');
    }
    const name = clampString(draft.name, 80);
    if (!name) {
      throw new Error('Indique a marca/modelo do veículo.');
    }
    const rawYear = Number(draft.year);
    vehicle.name = name;
    vehicle.plate = clampString(draft.plate, 20).toUpperCase();
    vehicle.year = Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
    vehicle.notes = clampString(draft.notes, 300);
    vehicle.updatedAt = new Date().toISOString();

    writeLocalStore(store);
    return { vehicle };
  },

  deleteVehicle(token: string, id: string): { ok: boolean } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const prevLen = store.vehicles.length;
    store.vehicles = store.vehicles.filter((v) => !(v.id === id && v.ownerId === user.id));
    if (store.vehicles.length === prevLen) {
      throw new Error('Veículo não encontrado.');
    }
    store.vehicleExpenses = store.vehicleExpenses.filter(
      (ve) => !(ve.vehicleId === id && ve.ownerId === user.id),
    );
    writeLocalStore(store);
    return { ok: true };
  },

  createVehicleExpense(
    token: string,
    draft: VehicleExpenseDraftInput,
  ): { expense: VehicleExpense } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const vehicleId = clampString(draft.vehicleId, 64);
    if (!store.vehicles.some((v) => v.id === vehicleId && v.ownerId === user.id)) {
      throw new Error('Veículo não encontrado.');
    }
    const title = clampString(draft.title, 100);
    if (!title) {
      throw new Error('Indique a descrição do gasto.');
    }
    const category: VehicleExpenseCategory = VALID_VEHICLE_CATEGORIES.includes(draft.category)
      ? draft.category
      : 'other';
    const isInstallment = category === 'installment';
    const downPayment = isInstallment ? clampNumber(draft.downPayment, 0, 100000000) : 0;
    const totalInstallments = isInstallment
      ? Math.round(clampNumber(draft.totalInstallments, 0, 600))
      : 0;
    const paidInstallments = isInstallment
      ? Math.round(
          clampNumber(
            draft.paidInstallments,
            0,
            totalInstallments > 0 ? totalInstallments : 600,
          ),
        )
      : 0;
    const isPaid =
      isInstallment && totalInstallments > 0
        ? paidInstallments >= totalInstallments
        : draft.isPaid !== false;
    const now = new Date().toISOString();
    const expense: VehicleExpense = {
      id: makeId('vexp'),
      ownerId: user.id,
      vehicleId,
      category,
      title,
      provider: clampString(draft.provider, 80),
      amount: clampNumber(draft.amount, 0.01, 10000000),
      date: DATE_REGEX.test(draft.date) ? draft.date : todayISO(),
      dueDate: DATE_REGEX.test(draft.dueDate) ? draft.dueDate : '',
      isPaid,
      odometerKm: Math.round(clampNumber(draft.odometerKm, 0, 5000000)),
      downPayment,
      totalInstallments,
      paidInstallments,
      notes: clampString(draft.notes, 300),
      createdAt: now,
      updatedAt: now,
    };

    store.vehicleExpenses.push(expense);
    writeLocalStore(store);
    return { expense };
  },

  updateVehicleExpense(
    token: string,
    id: string,
    draft: VehicleExpenseDraftInput,
  ): { expense: VehicleExpense } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const expense = store.vehicleExpenses.find((ve) => ve.id === id && ve.ownerId === user.id);
    if (!expense) {
      throw new Error('Gasto de veículo não encontrado.');
    }
    const vehicleId = clampString(draft.vehicleId, 64) || expense.vehicleId;
    if (!store.vehicles.some((v) => v.id === vehicleId && v.ownerId === user.id)) {
      throw new Error('Veículo selecionado não encontrado.');
    }
    const title = clampString(draft.title, 100);
    if (!title) {
      throw new Error('Indique a descrição do gasto.');
    }

    const nextCategory = VALID_VEHICLE_CATEGORIES.includes(draft.category)
      ? draft.category
      : expense.category;
    const isInstallment = nextCategory === 'installment';
    const nextDownPayment = isInstallment ? clampNumber(draft.downPayment, 0, 100000000) : 0;
    const nextTotalInstallments = isInstallment
      ? Math.round(clampNumber(draft.totalInstallments, 0, 600))
      : 0;
    const nextPaidInstallments = isInstallment
      ? Math.round(
          clampNumber(
            draft.paidInstallments,
            0,
            nextTotalInstallments > 0 ? nextTotalInstallments : 600,
          ),
        )
      : 0;

    expense.vehicleId = vehicleId;
    expense.category = nextCategory;
    expense.title = title;
    expense.provider = clampString(draft.provider, 80);
    expense.amount = clampNumber(draft.amount, 0.01, 10000000);
    expense.date = DATE_REGEX.test(draft.date) ? draft.date : expense.date;
    expense.dueDate = DATE_REGEX.test(draft.dueDate) ? draft.dueDate : '';
    expense.downPayment = nextDownPayment;
    expense.totalInstallments = nextTotalInstallments;
    expense.paidInstallments = nextPaidInstallments;
    expense.isPaid =
      isInstallment && nextTotalInstallments > 0
        ? nextPaidInstallments >= nextTotalInstallments
        : typeof draft.isPaid === 'boolean'
          ? draft.isPaid
          : expense.isPaid;
    expense.odometerKm = Math.round(clampNumber(draft.odometerKm, 0, 5000000));
    expense.notes = clampString(draft.notes, 300);
    expense.updatedAt = new Date().toISOString();

    writeLocalStore(store);
    return { expense };
  },

  payVehicleExpenseInstallment(
    token: string,
    id: string,
    options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
  ): { expense: VehicleExpense } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const expense = store.vehicleExpenses.find((ve) => ve.id === id && ve.ownerId === user.id);
    if (!expense) {
      throw new Error('Gasto de veículo não encontrado.');
    }
    if (expense.category !== 'installment' || expense.totalInstallments <= 0) {
      throw new Error('Este registo não tem prestações contratadas para abater.');
    }

    const revert = Boolean(options.revert);
    const advanceDueDate = Boolean(options.advanceDueDate);

    if (revert) {
      if (expense.paidInstallments <= 0) {
        throw new Error('Não existem prestações pagas para desfazer.');
      }
      expense.paidInstallments = Math.max(0, expense.paidInstallments - 1);
      if (advanceDueDate && expense.dueDate && DATE_REGEX.test(expense.dueDate)) {
        expense.dueDate = addMonthsISO(expense.dueDate, -1);
      }
    } else {
      const remaining = Math.max(0, expense.totalInstallments - expense.paidInstallments);
      if (remaining <= 0) {
        throw new Error('Todas as prestações deste veículo já foram liquidadas.');
      }
      const count = Math.round(clampNumber(options.count ?? 1, 1, remaining));
      expense.paidInstallments = Math.min(
        expense.totalInstallments,
        expense.paidInstallments + count,
      );
      if (advanceDueDate && expense.dueDate && DATE_REGEX.test(expense.dueDate)) {
        expense.dueDate = addMonthsISO(expense.dueDate, count);
      }
    }

    expense.isPaid = expense.paidInstallments >= expense.totalInstallments;
    expense.updatedAt = new Date().toISOString();
    writeLocalStore(store);
    return { expense };
  },

  toggleVehicleExpensePaid(
    token: string,
    id: string,
    isPaid?: boolean,
  ): { expense: VehicleExpense } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const expense = store.vehicleExpenses.find((ve) => ve.id === id && ve.ownerId === user.id);
    if (!expense) {
      throw new Error('Gasto de veículo não encontrado.');
    }
    const nextIsPaid = typeof isPaid === 'boolean' ? isPaid : !expense.isPaid;
    if (expense.category === 'installment' && expense.totalInstallments > 0) {
      expense.paidInstallments = nextIsPaid
        ? expense.totalInstallments
        : Math.max(0, expense.totalInstallments - 1);
      expense.isPaid = expense.paidInstallments >= expense.totalInstallments;
    } else {
      expense.isPaid = nextIsPaid;
    }
    expense.updatedAt = new Date().toISOString();
    writeLocalStore(store);
    return { expense };
  },

  deleteVehicleExpense(token: string, id: string): { ok: boolean } {
    const store = readLocalStore();
    const user = requireAuth(store, token);
    const prevLen = store.vehicleExpenses.length;
    store.vehicleExpenses = store.vehicleExpenses.filter(
      (ve) => !(ve.id === id && ve.ownerId === user.id),
    );
    if (store.vehicleExpenses.length === prevLen) {
      throw new Error('Gasto de veículo não encontrado.');
    }
    writeLocalStore(store);
    return { ok: true };
  },

  getAdminUsers(token: string): { users: AuthUser[] } {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    requireAdmin(caller);
    const users = store.accounts.map(toPublicAccount).sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
    return { users };
  },

  async createAdminUser(
    token: string,
    payload: {
      username: string;
      displayName: string;
      password: string;
      role: UserRole;
      isActive: boolean;
    },
  ): Promise<{ user: AuthUser }> {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    requireAdmin(caller);

    const username = clampString(payload.username, 40);
    const displayName = clampString(payload.displayName, 80) || username;
    const password = typeof payload.password === 'string' ? payload.password : '';
    const role: UserRole = payload.role === 'admin' ? 'admin' : 'user';
    const isActive = payload.isActive !== false;

    if (!USERNAME_REGEX.test(username)) {
      throw new Error('Nome de utilizador inválido (use 2-40 letras, números, _ . -).');
    }
    if (password.length < 4 || password.length > 100) {
      throw new Error('A palavra-passe inicial deve ter entre 4 e 100 caracteres.');
    }
    const usernameLower = username.toLowerCase();
    if (store.accounts.some((a) => a.usernameLower === usernameLower)) {
      throw new Error('Já existe uma conta com este nome de utilizador.');
    }

    const now = new Date().toISOString();
    const { salt, hash } = await hashPassword(password);
    const newAccount: StoredAccount = {
      id: makeId('usr'),
      username,
      usernameLower,
      displayName,
      role,
      isActive,
      passwordSalt: salt,
      passwordHash: hash,
      tokenVersion: 1,
      createdAt: now,
      updatedAt: now,
    };

    store.accounts.push(newAccount);
    getOrCreateUserSettings(store, newAccount.id);
    writeLocalStore(store);

    return { user: toPublicAccount(newAccount) };
  },

  async updateAdminUser(
    token: string,
    id: string,
    payload: {
      username?: string;
      displayName?: string;
      password?: string;
      role?: UserRole;
      isActive?: boolean;
    },
  ): Promise<{ user: AuthUser }> {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    requireAdmin(caller);

    const target = store.accounts.find((a) => a.id === id);
    if (!target) {
      throw new Error('Conta não encontrada.');
    }

    const nextRole: UserRole =
      payload.role === 'admin' ? 'admin' : payload.role === 'user' ? 'user' : target.role;
    const nextActive = typeof payload.isActive === 'boolean' ? payload.isActive : target.isActive;

    const activeAdmins = store.accounts.filter((a) => a.role === 'admin' && a.isActive);
    const wouldRemoveLastAdmin =
      target.role === 'admin' &&
      target.isActive &&
      (nextRole !== 'admin' || !nextActive) &&
      activeAdmins.length <= 1;

    if (wouldRemoveLastAdmin) {
      throw new Error('Deve existir pelo menos um administrador ativo no sistema.');
    }

    if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
      target.displayName = clampString(payload.displayName, 80);
    }

    if (typeof payload.username === 'string' && payload.username.trim()) {
      const nextUsername = clampString(payload.username, 40);
      if (!USERNAME_REGEX.test(nextUsername)) {
        throw new Error('Nome de utilizador inválido.');
      }
      const lower = nextUsername.toLowerCase();
      if (store.accounts.some((a) => a.id !== target.id && a.usernameLower === lower)) {
        throw new Error('Já existe outro utilizador com esse nome.');
      }
      target.username = nextUsername;
      target.usernameLower = lower;
    }

    if (typeof payload.password === 'string' && payload.password.length > 0) {
      if (payload.password.length < 4 || payload.password.length > 100) {
        throw new Error('A palavra-passe deve ter entre 4 e 100 caracteres.');
      }
      const { salt, hash } = await hashPassword(payload.password);
      target.passwordSalt = salt;
      target.passwordHash = hash;
      target.tokenVersion += 1;
    }

    if (target.role !== nextRole || target.isActive !== nextActive) {
      target.tokenVersion += 1;
    }

    target.role = nextRole;
    target.isActive = nextActive;
    target.updatedAt = new Date().toISOString();
    writeLocalStore(store);

    return { user: toPublicAccount(target) };
  },

  deleteAdminUser(token: string, id: string): { ok: boolean } {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    requireAdmin(caller);

    if (id === caller.id) {
      throw new Error('Não pode eliminar a sua própria conta ativa.');
    }
    const target = store.accounts.find((a) => a.id === id);
    if (!target) {
      throw new Error('Conta não encontrada.');
    }
    const activeAdmins = store.accounts.filter((a) => a.role === 'admin' && a.isActive);
    if (target.role === 'admin' && target.isActive && activeAdmins.length <= 1) {
      throw new Error('Não é possível eliminar o único administrador ativo.');
    }

    store.accounts = store.accounts.filter((a) => a.id !== target.id);
    store.obligations = store.obligations.filter((o) => o.ownerId !== target.id);
    store.payments = store.payments.filter((p) => p.ownerId !== target.id);
    store.vehicles = store.vehicles.filter((v) => v.ownerId !== target.id);
    store.vehicleExpenses = store.vehicleExpenses.filter((ve) => ve.ownerId !== target.id);
    delete store.settingsByUser[target.id];
    writeLocalStore(store);
    return { ok: true };
  },

  async updateAdminCredentials(
    token: string,
    payload: {
      currentPassword: string;
      newUsername: string;
      newPassword?: string;
      displayName?: string;
    },
  ): Promise<{ token: string; user: AuthUser }> {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    requireAdmin(caller);

    const admin = store.accounts.find((a) => a.id === caller.id);
    if (!admin) {
      throw new Error('Administrador não encontrado.');
    }

    if (!(await verifyPassword(payload.currentPassword, admin.passwordSalt, admin.passwordHash))) {
      throw new Error('Palavra-passe atual incorreta.');
    }

    const newUsername = clampString(payload.newUsername || admin.username, 40);
    if (!USERNAME_REGEX.test(newUsername)) {
      throw new Error('Novo nome de utilizador inválido (2-40 caracteres, sem espaços).');
    }
    const lower = newUsername.toLowerCase();
    if (store.accounts.some((a) => a.id !== admin.id && a.usernameLower === lower)) {
      throw new Error('Esse nome de utilizador já está em uso.');
    }

    const newPassword = typeof payload.newPassword === 'string' ? payload.newPassword : '';
    if (newPassword.length > 0) {
      if (newPassword.length < 4 || newPassword.length > 100) {
        throw new Error('A nova palavra-passe deve ter entre 4 e 100 caracteres.');
      }
      const { salt, hash } = await hashPassword(newPassword);
      admin.passwordSalt = salt;
      admin.passwordHash = hash;
    }

    if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
      admin.displayName = clampString(payload.displayName, 80);
    }

    admin.username = newUsername;
    admin.usernameLower = lower;
    admin.tokenVersion += 1;
    admin.updatedAt = new Date().toISOString();
    writeLocalStore(store);

    return { token: issueToken(admin), user: toPublicAccount(admin) };
  },

  updateAppConfig(token: string, config: AppConfig): { appConfig: AppConfig } {
    const store = readLocalStore();
    const caller = requireAuth(store, token);
    requireAdmin(caller);

    const rawCats = Array.isArray(config.enabledCategories) ? config.enabledCategories : [];
    const filteredCats = rawCats.filter((c): c is ObligationCategory =>
      VALID_CATEGORIES.includes(c),
    );

    const updated: AppConfig = {
      appName: clampString(config.appName, 60) || 'Gestão Pessoal',
      appSubtitle: clampString(config.appSubtitle, 140),
      environmentTheme: VALID_THEMES.includes(config.environmentTheme)
        ? config.environmentTheme
        : store.appConfig.environmentTheme,
      defaultCurrency: VALID_CURRENCIES.includes(config.defaultCurrency)
        ? config.defaultCurrency
        : store.appConfig.defaultCurrency,
      defaultAlertDays: Math.round(clampNumber(config.defaultAlertDays, 0, 60)),
      defaultPayoffStrategy: VALID_STRATEGIES.includes(config.defaultPayoffStrategy)
        ? config.defaultPayoffStrategy
        : store.appConfig.defaultPayoffStrategy,
      defaultMonthlyBudget: clampNumber(config.defaultMonthlyBudget, 0, 10000000),
      allowSampleDataButton: Boolean(config.allowSampleDataButton),
      enabledCategories: filteredCats.length > 0 ? filteredCats.slice(0, 5) : ['cards'],
      maintenanceNotice: clampString(config.maintenanceNotice, 240),
      updatedBy: caller.id,
      updatedAt: new Date().toISOString(),
    };

    store.appConfig = updated;
    writeLocalStore(store);
    return { appConfig: updated };
  },
};
