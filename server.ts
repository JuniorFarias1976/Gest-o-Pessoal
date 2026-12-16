import crypto from 'crypto';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';

type ObligationCategory = 'cards' | 'gym' | 'telecom' | 'financing' | 'other';
type ObligationKind = 'installment' | 'card_debt' | 'recurring';
type ObligationStatus = 'active' | 'paid_off' | 'paused';
type PayoffStrategy = 'avalanche' | 'snowball' | 'due_date';
type CurrencyCode = 'EUR' | 'BRL' | 'USD';
type UserRole = 'user' | 'admin';
type EnvironmentTheme = 'classic' | 'executive';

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

interface StoredAppConfig {
  appName: string;
  appSubtitle: string;
  environmentTheme: EnvironmentTheme;
  defaultCurrency: CurrencyCode;
  defaultAlertDays: number;
  defaultPayoffStrategy: PayoffStrategy;
  defaultMonthlyBudget: number;
  allowSampleDataButton: boolean;
  enabledCategories: ObligationCategory[];
  maintenanceNotice: string;
  updatedBy: string;
  updatedAt: string;
}

interface StoredUserSettings {
  ownerId: string;
  monthlyBudget: number;
  payoffStrategy: PayoffStrategy;
  defaultAlertDays: number;
  currency: CurrencyCode;
  updatedAt: string;
}

interface StoredObligation {
  id: string;
  ownerId: string;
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
  createdAt: string;
  updatedAt: string;
}

interface StoredPayment {
  id: string;
  ownerId: string;
  obligationId: string;
  obligationTitle: string;
  category: ObligationCategory;
  amount: number;
  paidDate: string;
  installmentNumber: number;
  note: string;
  createdAt: string;
}

type VehicleExpenseCategory =
  | 'iuc'
  | 'inspection'
  | 'insurance'
  | 'installment'
  | 'workshop'
  | 'fuel'
  | 'tolls'
  | 'other';

interface StoredVehicle {
  id: string;
  ownerId: string;
  name: string;
  plate: string;
  year: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredVehicleExpense {
  id: string;
  ownerId: string;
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
  createdAt: string;
  updatedAt: string;
}

interface StoreData {
  appConfig: StoredAppConfig;
  accounts: StoredAccount[];
  settingsByUser: Record<string, StoredUserSettings>;
  obligations: StoredObligation[];
  payments: StoredPayment[];
  vehicles: StoredVehicle[];
  vehicleExpenses: StoredVehicleExpense[];
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredAccount;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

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
const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{2,40}$/;

function defaultAppConfig(): StoredAppConfig {
  return {
    appName: 'Gestão Pessoal',
    appSubtitle: 'Gestão de Prestações, Dívidas de Cartões e Plano de Pagamentos',
    environmentTheme: 'executive',
    defaultCurrency: 'EUR',
    defaultAlertDays: 5,
    defaultPayoffStrategy: 'avalanche',
    defaultMonthlyBudget: 850,
    allowSampleDataButton: true,
    enabledCategories: ['cards', 'financing', 'gym', 'telecom', 'other'],
    maintenanceNotice: '',
    updatedBy: 'system',
    updatedAt: new Date().toISOString(),
  };
}

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function readStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreData = {
      appConfig: defaultAppConfig(),
      accounts: [],
      settingsByUser: {},
      obligations: [],
      payments: [],
      vehicles: [],
      vehicleExpenses: [],
    };
    writeStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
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

function writeStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function syncEnvAdminIfConfigured(store: StoreData): StoreData {
  const initialPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim() || '123456';

  const hasAdmin = store.accounts.some((a) => a.role === 'admin');
  if (!hasAdmin) {
    const now = new Date().toISOString();
    const { salt, hash } = hashPassword(initialPassword);
    const adminAcc: StoredAccount = {
      id: `usr_${crypto.randomUUID().replace(/-/g, '')}`,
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
    writeStore(store);
  }
  return store;
}

function signSessionToken(account: StoredAccount): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: account.id,
      tv: account.tokenVersion,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { sub: string; tv: number; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      tv?: number;
      exp?: number;
    };
    if (!parsed.sub || typeof parsed.tv !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return { sub: parsed.sub, tv: parsed.tv, exp: parsed.exp };
  } catch {
    return null;
  }
}

function toPublicAccount(account: StoredAccount) {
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

function getOrCreateUserSettings(store: StoreData, userId: string): StoredUserSettings {
  if (!store.settingsByUser[userId]) {
    store.settingsByUser[userId] = {
      ownerId: userId,
      monthlyBudget: store.appConfig.defaultMonthlyBudget,
      payoffStrategy: store.appConfig.defaultPayoffStrategy,
      defaultAlertDays: store.appConfig.defaultAlertDays,
      currency: store.appConfig.defaultCurrency,
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
  }
  return store.settingsByUser[userId];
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

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão não autenticada.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Inicie sessão novamente.' });
    return;
  }
  const store = syncEnvAdminIfConfigured(readStore());
  const account = store.accounts.find((a) => a.id === claims.sub);
  if (!account || account.tokenVersion !== claims.tv || !account.isActive) {
    res.status(401).json({ error: 'Conta inativa ou sessão revogada.' });
    return;
  }
  req.authUser = account;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Acesso reservado a administradores.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public auth status endpoint (checks if initial admin setup is needed)
  app.get('/api/auth/status', (_req, res) => {
    const store = syncEnvAdminIfConfigured(readStore());
    const hasAdmin = store.accounts.some((a) => a.role === 'admin');
    res.json({
      needsAdminSetup: !hasAdmin,
      appName: store.appConfig.appName,
      appSubtitle: store.appConfig.appSubtitle,
      environmentTheme: store.appConfig.environmentTheme,
    });
  });

  // One-time initial Admin setup endpoint (locks permanently once claimed)
  app.post('/api/auth/bootstrap-admin', (req, res) => {
    const store = syncEnvAdminIfConfigured(readStore());
    if (store.accounts.some((a) => a.role === 'admin')) {
      res.status(403).json({ error: 'O administrador inicial já foi configurado.' });
      return;
    }

    const username = clampString(req.body?.username || 'Admin', 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName = clampString(req.body?.displayName || 'Administrador', 80);

    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({ error: 'Nome de utilizador inválido (2-40 caracteres alfanuméricos, _ . -).' });
      return;
    }
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ error: 'A palavra-passe deve ter entre 4 e 100 caracteres.' });
      return;
    }

    const now = new Date().toISOString();
    const { salt, hash } = hashPassword(password);
    const adminAcc: StoredAccount = {
      id: `usr_${crypto.randomUUID().replace(/-/g, '')}`,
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
    writeStore(store);

    const token = signSessionToken(adminAcc);
    res.status(201).json({
      token,
      user: toPublicAccount(adminAcc),
      appConfig: store.appConfig,
      settings,
    });
  });

  // Username + password login
  app.post('/api/auth/login', (req, res) => {
    const store = syncEnvAdminIfConfigured(readStore());
    const username = clampString(req.body?.username, 40).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Introduza o utilizador e a palavra-passe.' });
      return;
    }

    const account = store.accounts.find((a) => a.usernameLower === username);
    if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
      res.status(401).json({ error: 'Utilizador ou palavra-passe incorretos.' });
      return;
    }

    if (!account.isActive) {
      res.status(403).json({ error: 'Esta conta foi desativada pelo administrador.' });
      return;
    }

    const settings = getOrCreateUserSettings(store, account.id);
    const token = signSessionToken(account);
    res.json({
      token,
      user: toPublicAccount(account),
      appConfig: store.appConfig,
      settings,
    });
  });

  // Authenticated user's workspace bundle
  app.get('/api/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(store, userId);
    const obligations = store.obligations
      .filter((o) => o.ownerId === userId)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    const payments = store.payments
      .filter((p) => p.ownerId === userId)
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
    const vehicles = store.vehicles
      .filter((v) => v.ownerId === userId)
      .sort((a, b) => a.name.localeCompare(b.name));
    const vehicleExpenses = store.vehicleExpenses
      .filter((ve) => ve.ownerId === userId)
      .sort((a, b) => b.date.localeCompare(a.date));

    res.json({
      user: toPublicAccount(req.authUser!),
      appConfig: store.appConfig,
      settings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    });
  });

  // Non-destructive workspace restore / merge (auto-recovery after container reset, cloud sync, or JSON backup import)
  app.post('/api/workspace/restore', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const now = new Date().toISOString();
    const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

    const hadNoData =
      !store.obligations.some((o) => o.ownerId === userId) &&
      !store.payments.some((p) => p.ownerId === userId) &&
      !store.vehicles.some((v) => v.ownerId === userId) &&
      !store.vehicleExpenses.some((ve) => ve.ownerId === userId);

    const mergeNewer = req.body?.mergeNewer === true;
    const parseIsoMs = (val: unknown): number => {
      if (typeof val !== 'string' || !val) return 0;
      const ms = Date.parse(val);
      return Number.isFinite(ms) ? ms : 0;
    };

    const existingObMap = new Map<string, StoredObligation>(
      store.obligations.filter((o) => o.ownerId === userId).map((o) => [o.id, o]),
    );
    const existingPayIds = new Set(
      store.payments.filter((p) => p.ownerId === userId).map((p) => p.id),
    );
    const existingVehMap = new Map<string, StoredVehicle>(
      store.vehicles.filter((v) => v.ownerId === userId).map((v) => [v.id, v]),
    );
    const existingVExpMap = new Map<string, StoredVehicleExpense>(
      store.vehicleExpenses.filter((ve) => ve.ownerId === userId).map((ve) => [ve.id, ve]),
    );

    let addedObligations = 0;
    let addedPayments = 0;
    let addedVehicles = 0;
    let addedVehicleExpenses = 0;
    let updatedAny = false;

    // 1. Merge obligations (inserts missing IDs; updates existing IDs when mergeNewer && incoming is newer)
    const incomingObligations = Array.isArray(req.body?.obligations)
      ? req.body.obligations.slice(0, 1000)
      : [];
    for (const raw of incomingObligations) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const rawId = typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
        ? rec.id
        : `ob_${crypto.randomUUID().replace(/-/g, '')}`;
      const existingOb = existingObMap.get(rawId);
      const title = clampString(rec.title, 100);
      if (!title) continue;
      const incomingUpdatedAt =
        typeof rec.updatedAt === 'string' && rec.updatedAt ? rec.updatedAt : now;

      if (existingOb) {
        if (!mergeNewer) continue;
        if (parseIsoMs(incomingUpdatedAt) <= parseIsoMs(existingOb.updatedAt)) continue;
        existingOb.title = title;
        existingOb.provider = clampString(rec.provider, 80);
        existingOb.category = VALID_CATEGORIES.includes(rec.category as ObligationCategory)
          ? (rec.category as ObligationCategory)
          : existingOb.category;
        existingOb.kind = VALID_KINDS.includes(rec.kind as ObligationKind)
          ? (rec.kind as ObligationKind)
          : existingOb.kind;
        existingOb.installmentAmount = clampNumber(rec.installmentAmount, 0.01, 10000000);
        existingOb.totalAmount = clampNumber(rec.totalAmount, 0, 100000000);
        existingOb.remainingAmount = clampNumber(rec.remainingAmount, 0, 100000000);
        existingOb.totalInstallments = Math.round(clampNumber(rec.totalInstallments, 0, 600));
        existingOb.paidInstallments = Math.round(clampNumber(rec.paidInstallments, 0, 600));
        existingOb.interestRateMonthly = clampNumber(rec.interestRateMonthly, 0, 100);
        existingOb.nextDueDate =
          typeof rec.nextDueDate === 'string' && DATE_REGEX.test(rec.nextDueDate)
            ? rec.nextDueDate
            : existingOb.nextDueDate;
        existingOb.alertDaysBefore = Math.round(clampNumber(rec.alertDaysBefore, 0, 60));
        existingOb.status = VALID_STATUSES.includes(rec.status as ObligationStatus)
          ? (rec.status as ObligationStatus)
          : existingOb.status;
        existingOb.notes = clampString(rec.notes, 300);
        existingOb.updatedAt = incomingUpdatedAt;
        updatedAny = true;
        addedObligations += 1;
        continue;
      }

      const ob: StoredObligation = {
        id: rawId,
        ownerId: userId,
        title,
        provider: clampString(rec.provider, 80),
        category: VALID_CATEGORIES.includes(rec.category as ObligationCategory)
          ? (rec.category as ObligationCategory)
          : 'cards',
        kind: VALID_KINDS.includes(rec.kind as ObligationKind)
          ? (rec.kind as ObligationKind)
          : 'installment',
        installmentAmount: clampNumber(rec.installmentAmount, 0.01, 10000000),
        totalAmount: clampNumber(rec.totalAmount, 0, 100000000),
        remainingAmount: clampNumber(rec.remainingAmount, 0, 100000000),
        totalInstallments: Math.round(clampNumber(rec.totalInstallments, 0, 600)),
        paidInstallments: Math.round(clampNumber(rec.paidInstallments, 0, 600)),
        interestRateMonthly: clampNumber(rec.interestRateMonthly, 0, 100),
        nextDueDate:
          typeof rec.nextDueDate === 'string' && DATE_REGEX.test(rec.nextDueDate)
            ? rec.nextDueDate
            : todayISO(),
        alertDaysBefore: Math.round(clampNumber(rec.alertDaysBefore, 0, 60)),
        status: VALID_STATUSES.includes(rec.status as ObligationStatus)
          ? (rec.status as ObligationStatus)
          : 'active',
        notes: clampString(rec.notes, 300),
        createdAt: typeof rec.createdAt === 'string' && rec.createdAt ? rec.createdAt : now,
        updatedAt: incomingUpdatedAt,
      };
      store.obligations.push(ob);
      existingObMap.set(ob.id, ob);
      addedObligations += 1;
    }

    // 2. Merge payments
    const incomingPayments = Array.isArray(req.body?.payments)
      ? req.body.payments.slice(0, 2000)
      : [];
    for (const raw of incomingPayments) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const rawId = typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
        ? rec.id
        : `pay_${crypto.randomUUID().replace(/-/g, '')}`;
      if (existingPayIds.has(rawId)) continue;
      const obligationId = clampString(rec.obligationId, 128);
      const obligationTitle = clampString(rec.obligationTitle, 100);
      if (!obligationId || !obligationTitle) continue;
      const payment: StoredPayment = {
        id: rawId,
        ownerId: userId,
        obligationId,
        obligationTitle,
        category: VALID_CATEGORIES.includes(rec.category as ObligationCategory)
          ? (rec.category as ObligationCategory)
          : 'other',
        amount: clampNumber(rec.amount, 0.01, 10000000),
        paidDate:
          typeof rec.paidDate === 'string' && DATE_REGEX.test(rec.paidDate)
            ? rec.paidDate
            : todayISO(),
        installmentNumber: Math.round(clampNumber(rec.installmentNumber, 0, 600)),
        note: clampString(rec.note, 200),
        createdAt: typeof rec.createdAt === 'string' && rec.createdAt ? rec.createdAt : now,
      };
      store.payments.push(payment);
      existingPayIds.add(payment.id);
      addedPayments += 1;
    }

    // 3. Merge vehicles
    const incomingVehicles = Array.isArray(req.body?.vehicles)
      ? req.body.vehicles.slice(0, 500)
      : [];
    for (const raw of incomingVehicles) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const rawId = typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
        ? rec.id
        : `veh_${crypto.randomUUID().replace(/-/g, '')}`;
      const existingVeh = existingVehMap.get(rawId);
      const name = clampString(rec.name, 80);
      if (!name) continue;
      const rawYear = Number(rec.year);
      const year =
        Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
      const incomingUpdatedAt =
        typeof rec.updatedAt === 'string' && rec.updatedAt ? rec.updatedAt : now;

      if (existingVeh) {
        if (!mergeNewer) continue;
        if (parseIsoMs(incomingUpdatedAt) <= parseIsoMs(existingVeh.updatedAt)) continue;
        existingVeh.name = name;
        existingVeh.plate = clampString(rec.plate, 20).toUpperCase();
        existingVeh.year = year;
        existingVeh.notes = clampString(rec.notes, 300);
        existingVeh.updatedAt = incomingUpdatedAt;
        updatedAny = true;
        addedVehicles += 1;
        continue;
      }

      const vehicle: StoredVehicle = {
        id: rawId,
        ownerId: userId,
        name,
        plate: clampString(rec.plate, 20).toUpperCase(),
        year,
        notes: clampString(rec.notes, 300),
        createdAt: typeof rec.createdAt === 'string' && rec.createdAt ? rec.createdAt : now,
        updatedAt: incomingUpdatedAt,
      };
      store.vehicles.push(vehicle);
      existingVehMap.set(vehicle.id, vehicle);
      addedVehicles += 1;
    }

    // 4. Merge vehicle expenses (must belong to a valid vehicle in existingVehMap)
    const incomingVehicleExpenses = Array.isArray(req.body?.vehicleExpenses)
      ? req.body.vehicleExpenses.slice(0, 2000)
      : [];
    for (const raw of incomingVehicleExpenses) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const rawId = typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
        ? rec.id
        : `vexp_${crypto.randomUUID().replace(/-/g, '')}`;
      const existingVExp = existingVExpMap.get(rawId);
      const vehicleId = clampString(rec.vehicleId, 128);
      if (!vehicleId || !existingVehMap.has(vehicleId)) continue;
      const title = clampString(rec.title, 100);
      if (!title) continue;
      const category: VehicleExpenseCategory = VALID_VEHICLE_CATEGORIES.includes(
        rec.category as VehicleExpenseCategory,
      )
        ? (rec.category as VehicleExpenseCategory)
        : 'other';
      const isInstallment = category === 'installment';
      const downPayment = isInstallment ? clampNumber(rec.downPayment, 0, 100000000) : 0;
      const totalInstallments = isInstallment
        ? Math.round(clampNumber(rec.totalInstallments, 0, 600))
        : 0;
      const paidInstallments = isInstallment
        ? Math.round(
            clampNumber(
              rec.paidInstallments,
              0,
              totalInstallments > 0 ? totalInstallments : 600,
            ),
          )
        : 0;
      const isPaid =
        isInstallment && totalInstallments > 0
          ? paidInstallments >= totalInstallments
          : rec.isPaid !== false;
      const incomingUpdatedAt =
        typeof rec.updatedAt === 'string' && rec.updatedAt ? rec.updatedAt : now;

      if (existingVExp) {
        if (!mergeNewer) continue;
        if (parseIsoMs(incomingUpdatedAt) <= parseIsoMs(existingVExp.updatedAt)) continue;
        existingVExp.vehicleId = vehicleId;
        existingVExp.category = category;
        existingVExp.title = title;
        existingVExp.provider = clampString(rec.provider, 80);
        existingVExp.amount = clampNumber(rec.amount, 0.01, 10000000);
        existingVExp.date =
          typeof rec.date === 'string' && DATE_REGEX.test(rec.date) ? rec.date : existingVExp.date;
        existingVExp.dueDate =
          typeof rec.dueDate === 'string' && DATE_REGEX.test(rec.dueDate) ? rec.dueDate : '';
        existingVExp.isPaid = isPaid;
        existingVExp.odometerKm = Math.round(clampNumber(rec.odometerKm, 0, 5000000));
        existingVExp.downPayment = downPayment;
        existingVExp.totalInstallments = totalInstallments;
        existingVExp.paidInstallments = paidInstallments;
        existingVExp.notes = clampString(rec.notes, 300);
        existingVExp.updatedAt = incomingUpdatedAt;
        updatedAny = true;
        addedVehicleExpenses += 1;
        continue;
      }

      const expense: StoredVehicleExpense = {
        id: rawId,
        ownerId: userId,
        vehicleId,
        category,
        title,
        provider: clampString(rec.provider, 80),
        amount: clampNumber(rec.amount, 0.01, 10000000),
        date:
          typeof rec.date === 'string' && DATE_REGEX.test(rec.date) ? rec.date : todayISO(),
        dueDate:
          typeof rec.dueDate === 'string' && DATE_REGEX.test(rec.dueDate) ? rec.dueDate : '',
        isPaid,
        odometerKm: Math.round(clampNumber(rec.odometerKm, 0, 5000000)),
        downPayment,
        totalInstallments,
        paidInstallments,
        notes: clampString(rec.notes, 300),
        createdAt: typeof rec.createdAt === 'string' && rec.createdAt ? rec.createdAt : now,
        updatedAt: incomingUpdatedAt,
      };
      store.vehicleExpenses.push(expense);
      existingVExpMap.set(expense.id, expense);
      addedVehicleExpenses += 1;
    }

    // 5. Merge settings when server had empty workspace, overwriteSettings === true, or mergeNewer && incoming is newer
    let settings = getOrCreateUserSettings(store, userId);
    const incomingSettings = req.body?.settings as Partial<StoredUserSettings> | undefined;
    const shouldMergeSettings =
      Boolean(incomingSettings && typeof incomingSettings === 'object') &&
      (hadNoData ||
        req.body?.overwriteSettings === true ||
        (mergeNewer &&
          parseIsoMs(incomingSettings?.updatedAt) > parseIsoMs(settings.updatedAt)));
    if (shouldMergeSettings && incomingSettings) {
      settings = {
        ownerId: userId,
        monthlyBudget: clampNumber(
          incomingSettings.monthlyBudget ?? settings.monthlyBudget,
          0,
          10000000,
        ),
        payoffStrategy: VALID_STRATEGIES.includes(incomingSettings.payoffStrategy as PayoffStrategy)
          ? (incomingSettings.payoffStrategy as PayoffStrategy)
          : settings.payoffStrategy,
        defaultAlertDays: Math.round(
          clampNumber(incomingSettings.defaultAlertDays ?? settings.defaultAlertDays, 0, 60),
        ),
        currency: VALID_CURRENCIES.includes(incomingSettings.currency as CurrencyCode)
          ? (incomingSettings.currency as CurrencyCode)
          : settings.currency,
        updatedAt:
          typeof incomingSettings.updatedAt === 'string' && incomingSettings.updatedAt
            ? incomingSettings.updatedAt
            : now,
      };
      store.settingsByUser[userId] = settings;
      updatedAny = true;
    }

    if (
      addedObligations > 0 ||
      addedPayments > 0 ||
      addedVehicles > 0 ||
      addedVehicleExpenses > 0 ||
      updatedAny
    ) {
      writeStore(store);
    }

    const obligations = store.obligations
      .filter((o) => o.ownerId === userId)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    const payments = store.payments
      .filter((p) => p.ownerId === userId)
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
    const vehicles = store.vehicles
      .filter((v) => v.ownerId === userId)
      .sort((a, b) => a.name.localeCompare(b.name));
    const vehicleExpenses = store.vehicleExpenses
      .filter((ve) => ve.ownerId === userId)
      .sort((a, b) => b.date.localeCompare(a.date));

    res.json({
      restored: {
        obligations: addedObligations,
        payments: addedPayments,
        vehicles: addedVehicles,
        vehicleExpenses: addedVehicleExpenses,
      },
      workspace: {
        user: toPublicAccount(req.authUser!),
        appConfig: store.appConfig,
        settings,
        obligations,
        payments,
        vehicles,
        vehicleExpenses,
      },
    });
  });

  // Update own password
  app.put('/api/auth/password', requireAuth, (req: AuthenticatedRequest, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 4 || newPassword.length > 100) {
      res.status(400).json({ error: 'A nova palavra-passe deve ter entre 4 e 100 caracteres.' });
      return;
    }

    const store = readStore();
    const account = store.accounts.find((a) => a.id === req.authUser!.id);
    if (!account || !verifyPassword(currentPassword, account.passwordSalt, account.passwordHash)) {
      res.status(401).json({ error: 'Palavra-passe atual incorreta.' });
      return;
    }

    const { salt, hash } = hashPassword(newPassword);
    account.passwordSalt = salt;
    account.passwordHash = hash;
    account.tokenVersion += 1;
    account.updatedAt = new Date().toISOString();
    writeStore(store);

    const token = signSessionToken(account);
    res.json({ token, user: toPublicAccount(account) });
  });

  // Update personal plan settings
  app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const current = getOrCreateUserSettings(store, userId);

    const strategy = VALID_STRATEGIES.includes(req.body?.payoffStrategy)
      ? (req.body.payoffStrategy as PayoffStrategy)
      : current.payoffStrategy;
    const currency = VALID_CURRENCIES.includes(req.body?.currency)
      ? (req.body.currency as CurrencyCode)
      : current.currency;

    const updated: StoredUserSettings = {
      ownerId: userId,
      monthlyBudget: clampNumber(req.body?.monthlyBudget, 0, 10000000),
      payoffStrategy: strategy,
      defaultAlertDays: Math.round(clampNumber(req.body?.defaultAlertDays, 0, 60)),
      currency,
      updatedAt: new Date().toISOString(),
    };

    store.settingsByUser[userId] = updated;
    writeStore(store);
    res.json({ settings: updated });
  });

  // Create obligation
  app.post('/api/obligations', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const now = new Date().toISOString();

    const title = clampString(req.body?.title, 100);
    if (!title) {
      res.status(400).json({ error: 'Indique o nome do compromisso.' });
      return;
    }

    const category = VALID_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as ObligationCategory)
      : 'cards';
    const kind = VALID_KINDS.includes(req.body?.kind)
      ? (req.body.kind as ObligationKind)
      : 'installment';
    const status = VALID_STATUSES.includes(req.body?.status)
      ? (req.body.status as ObligationStatus)
      : 'active';
    const nextDueDate =
      typeof req.body?.nextDueDate === 'string' && DATE_REGEX.test(req.body.nextDueDate)
        ? req.body.nextDueDate
        : todayISO();

    const ob: StoredObligation = {
      id: `ob_${crypto.randomUUID().replace(/-/g, '')}`,
      ownerId: userId,
      title,
      provider: clampString(req.body?.provider, 80),
      category,
      kind,
      installmentAmount: clampNumber(req.body?.installmentAmount, 0.01, 10000000),
      totalAmount: clampNumber(req.body?.totalAmount, 0, 100000000),
      remainingAmount: clampNumber(req.body?.remainingAmount, 0, 100000000),
      totalInstallments: Math.round(clampNumber(req.body?.totalInstallments, 0, 600)),
      paidInstallments: Math.round(clampNumber(req.body?.paidInstallments, 0, 600)),
      interestRateMonthly: clampNumber(req.body?.interestRateMonthly, 0, 100),
      nextDueDate,
      alertDaysBefore: Math.round(clampNumber(req.body?.alertDaysBefore, 0, 60)),
      status,
      notes: clampString(req.body?.notes, 300),
      createdAt: now,
      updatedAt: now,
    };

    store.obligations.push(ob);
    writeStore(store);
    res.status(201).json({ obligation: ob });
  });

  // Update obligation
  app.put('/api/obligations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const ob = store.obligations.find((o) => o.id === req.params.id && o.ownerId === userId);
    if (!ob) {
      res.status(404).json({ error: 'Compromisso não encontrado.' });
      return;
    }
    if (ob.status === 'paid_off') {
      res.status(400).json({ error: 'Compromisso já quitado não pode ser alterado.' });
      return;
    }

    const title = clampString(req.body?.title, 100);
    if (!title) {
      res.status(400).json({ error: 'Indique o nome do compromisso.' });
      return;
    }

    ob.title = title;
    ob.provider = clampString(req.body?.provider, 80);
    ob.category = VALID_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as ObligationCategory)
      : ob.category;
    ob.kind = VALID_KINDS.includes(req.body?.kind)
      ? (req.body.kind as ObligationKind)
      : ob.kind;
    ob.installmentAmount = clampNumber(req.body?.installmentAmount, 0.01, 10000000);
    ob.totalAmount = clampNumber(req.body?.totalAmount, 0, 100000000);
    ob.remainingAmount = clampNumber(req.body?.remainingAmount, 0, 100000000);
    ob.totalInstallments = Math.round(clampNumber(req.body?.totalInstallments, 0, 600));
    ob.paidInstallments = Math.round(clampNumber(req.body?.paidInstallments, 0, 600));
    ob.interestRateMonthly = clampNumber(req.body?.interestRateMonthly, 0, 100);
    ob.nextDueDate =
      typeof req.body?.nextDueDate === 'string' && DATE_REGEX.test(req.body.nextDueDate)
        ? req.body.nextDueDate
        : ob.nextDueDate;
    ob.alertDaysBefore = Math.round(clampNumber(req.body?.alertDaysBefore, 0, 60));
    ob.status = VALID_STATUSES.includes(req.body?.status)
      ? (req.body.status as ObligationStatus)
      : ob.status;
    ob.notes = clampString(req.body?.notes, 300);
    ob.updatedAt = new Date().toISOString();

    writeStore(store);
    res.json({ obligation: ob });
  });

  // Delete obligation
  app.delete('/api/obligations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const prevLen = store.obligations.length;
    store.obligations = store.obligations.filter(
      (o) => !(o.id === req.params.id && o.ownerId === userId),
    );
    if (store.obligations.length === prevLen) {
      res.status(404).json({ error: 'Compromisso não encontrado.' });
      return;
    }
    writeStore(store);
    res.json({ ok: true });
  });

  // Record payment on an obligation
  app.post('/api/obligations/:id/pay', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const ob = store.obligations.find((o) => o.id === req.params.id && o.ownerId === userId);
    if (!ob) {
      res.status(404).json({ error: 'Compromisso não encontrado.' });
      return;
    }
    if (ob.status === 'paid_off') {
      res.status(400).json({ error: 'Este compromisso já foi quitado.' });
      return;
    }

    const amount = clampNumber(req.body?.amount, 0.01, 10000000);
    const paidDate =
      typeof req.body?.paidDate === 'string' && DATE_REGEX.test(req.body.paidDate)
        ? req.body.paidDate
        : todayISO();
    const note = clampString(req.body?.note, 200);
    const advanceDueDate = Boolean(req.body?.advanceDueDate);
    const rawCount = req.body?.installmentsCount;
    const installmentsCount =
      typeof rawCount === 'number' && Number.isFinite(rawCount)
        ? Math.round(clampNumber(rawCount, 0, 600))
        : 1;
    const now = new Date().toISOString();

    if (installmentsCount > 0) {
      ob.paidInstallments = Math.min(
        ob.totalInstallments > 0 ? ob.totalInstallments : 600,
        ob.paidInstallments + installmentsCount,
      );
      if (advanceDueDate) {
        ob.nextDueDate = addMonthsISO(ob.nextDueDate, installmentsCount);
      }
    } else if (advanceDueDate) {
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

    const payment: StoredPayment = {
      id: `pay_${crypto.randomUUID().replace(/-/g, '')}`,
      ownerId: userId,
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
    writeStore(store);
    res.status(201).json({ obligation: ob, payment });
  });

  // Seed sample obligations for current user
  app.post('/api/obligations/seed-samples', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    if (!store.appConfig.allowSampleDataButton) {
      res.status(403).json({ error: 'Exemplos iniciais desativados pelo administrador.' });
      return;
    }
    const userId = req.authUser!.id;
    const today = todayISO();
    const now = new Date().toISOString();

    const samples: Omit<StoredObligation, 'id' | 'createdAt' | 'updatedAt'>[] = [
      {
        ownerId: userId,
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
        ownerId: userId,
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
        ownerId: userId,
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
        ownerId: userId,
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
        ownerId: userId,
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
        ownerId: userId,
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

    const created: StoredObligation[] = samples.map((s) => ({
      ...s,
      id: `ob_${crypto.randomUUID().replace(/-/g, '')}`,
      createdAt: now,
      updatedAt: now,
    }));

    store.obligations.push(...created);
    writeStore(store);
    res.status(201).json({ obligations: created });
  });

  // Delete payment record
  app.delete('/api/payments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const prevLen = store.payments.length;
    store.payments = store.payments.filter(
      (p) => !(p.id === req.params.id && p.ownerId === userId),
    );
    if (store.payments.length === prevLen) {
      res.status(404).json({ error: 'Registo de pagamento não encontrado.' });
      return;
    }
    writeStore(store);
    res.json({ ok: true });
  });

  // --- VEHICLE ROUTES ---
  app.post('/api/vehicles', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const name = clampString(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Indique a marca/modelo do veículo.' });
      return;
    }

    const plate = clampString(req.body?.plate, 20).toUpperCase();
    const rawYear = Number(req.body?.year);
    const year = Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
    const now = new Date().toISOString();

    const vehicle: StoredVehicle = {
      id: `veh_${crypto.randomUUID().replace(/-/g, '')}`,
      ownerId: userId,
      name,
      plate,
      year,
      notes: clampString(req.body?.notes, 300),
      createdAt: now,
      updatedAt: now,
    };

    store.vehicles.push(vehicle);
    writeStore(store);
    res.status(201).json({ vehicle });
  });

  app.put('/api/vehicles/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const vehicle = store.vehicles.find((v) => v.id === req.params.id && v.ownerId === userId);
    if (!vehicle) {
      res.status(404).json({ error: 'Veículo não encontrado.' });
      return;
    }

    const name = clampString(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Indique a marca/modelo do veículo.' });
      return;
    }

    const rawYear = Number(req.body?.year);
    vehicle.name = name;
    vehicle.plate = clampString(req.body?.plate, 20).toUpperCase();
    vehicle.year = Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
    vehicle.notes = clampString(req.body?.notes, 300);
    vehicle.updatedAt = new Date().toISOString();

    writeStore(store);
    res.json({ vehicle });
  });

  app.delete('/api/vehicles/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const prevLen = store.vehicles.length;
    store.vehicles = store.vehicles.filter(
      (v) => !(v.id === req.params.id && v.ownerId === userId),
    );
    if (store.vehicles.length === prevLen) {
      res.status(404).json({ error: 'Veículo não encontrado.' });
      return;
    }
    store.vehicleExpenses = store.vehicleExpenses.filter(
      (ve) => !(ve.vehicleId === req.params.id && ve.ownerId === userId),
    );
    writeStore(store);
    res.json({ ok: true });
  });

  app.post('/api/vehicle-expenses', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const vehicleId = clampString(req.body?.vehicleId, 64);
    const vehicleExists = store.vehicles.some((v) => v.id === vehicleId && v.ownerId === userId);
    if (!vehicleExists) {
      res.status(404).json({ error: 'Veículo não encontrado.' });
      return;
    }

    const title = clampString(req.body?.title, 100);
    if (!title) {
      res.status(400).json({ error: 'Indique a descrição do gasto.' });
      return;
    }

    const category: VehicleExpenseCategory = VALID_VEHICLE_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as VehicleExpenseCategory)
      : 'other';
    const date =
      typeof req.body?.date === 'string' && DATE_REGEX.test(req.body.date)
        ? req.body.date
        : todayISO();
    const dueDate =
      typeof req.body?.dueDate === 'string' && DATE_REGEX.test(req.body.dueDate)
        ? req.body.dueDate
        : '';
    const isInstallment = category === 'installment';
    const downPayment = isInstallment ? clampNumber(req.body?.downPayment, 0, 100000000) : 0;
    const totalInstallments = isInstallment
      ? Math.round(clampNumber(req.body?.totalInstallments, 0, 600))
      : 0;
    const paidInstallments = isInstallment
      ? Math.round(
          clampNumber(
            req.body?.paidInstallments,
            0,
            totalInstallments > 0 ? totalInstallments : 600,
          ),
        )
      : 0;
    const isPaid =
      isInstallment && totalInstallments > 0
        ? paidInstallments >= totalInstallments
        : req.body?.isPaid !== false;
    const now = new Date().toISOString();

    const expense: StoredVehicleExpense = {
      id: `vexp_${crypto.randomUUID().replace(/-/g, '')}`,
      ownerId: userId,
      vehicleId,
      category,
      title,
      provider: clampString(req.body?.provider, 80),
      amount: clampNumber(req.body?.amount, 0.01, 10000000),
      date,
      dueDate,
      isPaid,
      odometerKm: Math.round(clampNumber(req.body?.odometerKm, 0, 5000000)),
      downPayment,
      totalInstallments,
      paidInstallments,
      notes: clampString(req.body?.notes, 300),
      createdAt: now,
      updatedAt: now,
    };

    store.vehicleExpenses.push(expense);
    writeStore(store);
    res.status(201).json({ expense });
  });

  app.put('/api/vehicle-expenses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const expense = store.vehicleExpenses.find(
      (ve) => ve.id === req.params.id && ve.ownerId === userId,
    );
    if (!expense) {
      res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
      return;
    }

    const vehicleId = clampString(req.body?.vehicleId, 64) || expense.vehicleId;
    if (!store.vehicles.some((v) => v.id === vehicleId && v.ownerId === userId)) {
      res.status(404).json({ error: 'Veículo selecionado não encontrado.' });
      return;
    }

    const title = clampString(req.body?.title, 100);
    if (!title) {
      res.status(400).json({ error: 'Indique a descrição do gasto.' });
      return;
    }

    const nextCategory: VehicleExpenseCategory = VALID_VEHICLE_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as VehicleExpenseCategory)
      : expense.category;
    const isInstallment = nextCategory === 'installment';
    const nextDownPayment = isInstallment ? clampNumber(req.body?.downPayment, 0, 100000000) : 0;
    const nextTotalInstallments = isInstallment
      ? Math.round(clampNumber(req.body?.totalInstallments, 0, 600))
      : 0;
    const nextPaidInstallments = isInstallment
      ? Math.round(
          clampNumber(
            req.body?.paidInstallments,
            0,
            nextTotalInstallments > 0 ? nextTotalInstallments : 600,
          ),
        )
      : 0;

    expense.vehicleId = vehicleId;
    expense.category = nextCategory;
    expense.title = title;
    expense.provider = clampString(req.body?.provider, 80);
    expense.amount = clampNumber(req.body?.amount, 0.01, 10000000);
    expense.date =
      typeof req.body?.date === 'string' && DATE_REGEX.test(req.body.date)
        ? req.body.date
        : expense.date;
    expense.dueDate =
      typeof req.body?.dueDate === 'string' && DATE_REGEX.test(req.body.dueDate)
        ? req.body.dueDate
        : '';
    expense.downPayment = nextDownPayment;
    expense.totalInstallments = nextTotalInstallments;
    expense.paidInstallments = nextPaidInstallments;
    expense.isPaid =
      isInstallment && nextTotalInstallments > 0
        ? nextPaidInstallments >= nextTotalInstallments
        : typeof req.body?.isPaid === 'boolean'
          ? req.body.isPaid
          : expense.isPaid;
    expense.odometerKm = Math.round(clampNumber(req.body?.odometerKm, 0, 5000000));
    expense.notes = clampString(req.body?.notes, 300);
    expense.updatedAt = new Date().toISOString();

    writeStore(store);
    res.json({ expense });
  });

  app.post(
    '/api/vehicle-expenses/:id/pay-installment',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const store = readStore();
      const userId = req.authUser!.id;
      const expense = store.vehicleExpenses.find(
        (ve) => ve.id === req.params.id && ve.ownerId === userId,
      );
      if (!expense) {
        res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
        return;
      }
      if (expense.category !== 'installment' || expense.totalInstallments <= 0) {
        res.status(400).json({ error: 'Este registo não tem prestações contratadas para abater.' });
        return;
      }

      const revert = Boolean(req.body?.revert);
      const advanceDueDate = Boolean(req.body?.advanceDueDate);

      if (revert) {
        if (expense.paidInstallments <= 0) {
          res.status(400).json({ error: 'Não existem prestações pagas para desfazer.' });
          return;
        }
        expense.paidInstallments = Math.max(0, expense.paidInstallments - 1);
        if (advanceDueDate && expense.dueDate && DATE_REGEX.test(expense.dueDate)) {
          expense.dueDate = addMonthsISO(expense.dueDate, -1);
        }
      } else {
        const remaining = Math.max(0, expense.totalInstallments - expense.paidInstallments);
        if (remaining <= 0) {
          res.status(400).json({ error: 'Todas as prestações deste veículo já foram liquidadas.' });
          return;
        }
        const count = Math.round(clampNumber(req.body?.count ?? 1, 1, remaining));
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
      writeStore(store);
      res.json({ expense });
    },
  );

  app.patch('/api/vehicle-expenses/:id/toggle-paid', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const expense = store.vehicleExpenses.find(
      (ve) => ve.id === req.params.id && ve.ownerId === userId,
    );
    if (!expense) {
      res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
      return;
    }

    const nextIsPaid =
      typeof req.body?.isPaid === 'boolean' ? req.body.isPaid : !expense.isPaid;
    if (expense.category === 'installment' && expense.totalInstallments > 0) {
      expense.paidInstallments = nextIsPaid
        ? expense.totalInstallments
        : Math.max(0, expense.totalInstallments - 1);
      expense.isPaid = expense.paidInstallments >= expense.totalInstallments;
    } else {
      expense.isPaid = nextIsPaid;
    }
    expense.updatedAt = new Date().toISOString();
    writeStore(store);
    res.json({ expense });
  });

  app.delete('/api/vehicle-expenses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const userId = req.authUser!.id;
    const prevLen = store.vehicleExpenses.length;
    store.vehicleExpenses = store.vehicleExpenses.filter(
      (ve) => !(ve.id === req.params.id && ve.ownerId === userId),
    );
    if (store.vehicleExpenses.length === prevLen) {
      res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
      return;
    }
    writeStore(store);
    res.json({ ok: true });
  });

  // --- ADMIN ROUTES ---
  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    const store = readStore();
    const users = store.accounts
      .map(toPublicAccount)
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      });
    res.json({ users });
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const username = clampString(req.body?.username, 40);
    const displayName = clampString(req.body?.displayName, 80) || username;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'user';
    const isActive = req.body?.isActive !== false;

    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({ error: 'Nome de utilizador inválido (use 2-40 letras, números, _ . -).' });
      return;
    }
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ error: 'A palavra-passe inicial deve ter entre 4 e 100 caracteres.' });
      return;
    }

    const usernameLower = username.toLowerCase();
    if (store.accounts.some((a) => a.usernameLower === usernameLower)) {
      res.status(409).json({ error: 'Já existe uma conta com este nome de utilizador.' });
      return;
    }

    const now = new Date().toISOString();
    const { salt, hash } = hashPassword(password);
    const newAccount: StoredAccount = {
      id: `usr_${crypto.randomUUID().replace(/-/g, '')}`,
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
    writeStore(store);

    res.status(201).json({ user: toPublicAccount(newAccount) });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const target = store.accounts.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }

    const nextRole: UserRole =
      req.body?.role === 'admin' ? 'admin' : req.body?.role === 'user' ? 'user' : target.role;
    const nextActive =
      typeof req.body?.isActive === 'boolean' ? req.body.isActive : target.isActive;

    const activeAdmins = store.accounts.filter((a) => a.role === 'admin' && a.isActive);
    const wouldRemoveLastAdmin =
      target.role === 'admin' &&
      target.isActive &&
      (nextRole !== 'admin' || !nextActive) &&
      activeAdmins.length <= 1;

    if (wouldRemoveLastAdmin) {
      res.status(400).json({ error: 'Deve existir pelo menos um administrador ativo no sistema.' });
      return;
    }

    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim()) {
      target.displayName = clampString(req.body.displayName, 80);
    }

    if (typeof req.body?.username === 'string' && req.body.username.trim()) {
      const nextUsername = clampString(req.body.username, 40);
      if (!USERNAME_REGEX.test(nextUsername)) {
        res.status(400).json({ error: 'Nome de utilizador inválido.' });
        return;
      }
      const lower = nextUsername.toLowerCase();
      if (store.accounts.some((a) => a.id !== target.id && a.usernameLower === lower)) {
        res.status(409).json({ error: 'Já existe outro utilizador com esse nome.' });
        return;
      }
      target.username = nextUsername;
      target.usernameLower = lower;
    }

    if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
      if (req.body.password.length < 4 || req.body.password.length > 100) {
        res.status(400).json({ error: 'A palavra-passe deve ter entre 4 e 100 caracteres.' });
        return;
      }
      const { salt, hash } = hashPassword(req.body.password);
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
    writeStore(store);

    res.json({ user: toPublicAccount(target) });
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    if (req.params.id === req.authUser!.id) {
      res.status(400).json({ error: 'Não pode eliminar a sua própria conta ativa.' });
      return;
    }
    const target = store.accounts.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    const activeAdmins = store.accounts.filter((a) => a.role === 'admin' && a.isActive);
    if (target.role === 'admin' && target.isActive && activeAdmins.length <= 1) {
      res.status(400).json({ error: 'Não é possível eliminar o único administrador ativo.' });
      return;
    }

    store.accounts = store.accounts.filter((a) => a.id !== target.id);
    store.obligations = store.obligations.filter((o) => o.ownerId !== target.id);
    store.payments = store.payments.filter((p) => p.ownerId !== target.id);
    store.vehicles = store.vehicles.filter((v) => v.ownerId !== target.id);
    store.vehicleExpenses = store.vehicleExpenses.filter((ve) => ve.ownerId !== target.id);
    delete store.settingsByUser[target.id];
    writeStore(store);

    res.json({ ok: true });
  });

  // Admin redefines own username & password
  app.put('/api/admin/credentials', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const admin = store.accounts.find((a) => a.id === req.authUser!.id);
    if (!admin) {
      res.status(404).json({ error: 'Administrador não encontrado.' });
      return;
    }

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!verifyPassword(currentPassword, admin.passwordSalt, admin.passwordHash)) {
      res.status(401).json({ error: 'Palavra-passe atual incorreta.' });
      return;
    }

    const newUsername = clampString(req.body?.newUsername || admin.username, 40);
    if (!USERNAME_REGEX.test(newUsername)) {
      res.status(400).json({ error: 'Novo nome de utilizador inválido (2-40 caracteres, sem espaços).' });
      return;
    }
    const lower = newUsername.toLowerCase();
    if (store.accounts.some((a) => a.id !== admin.id && a.usernameLower === lower)) {
      res.status(409).json({ error: 'Esse nome de utilizador já está em uso.' });
      return;
    }

    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length > 0) {
      if (newPassword.length < 4 || newPassword.length > 100) {
        res.status(400).json({ error: 'A nova palavra-passe deve ter entre 4 e 100 caracteres.' });
        return;
      }
      const { salt, hash } = hashPassword(newPassword);
      admin.passwordSalt = salt;
      admin.passwordHash = hash;
    }

    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim()) {
      admin.displayName = clampString(req.body.displayName, 80);
    }

    admin.username = newUsername;
    admin.usernameLower = lower;
    admin.tokenVersion += 1;
    admin.updatedAt = new Date().toISOString();
    writeStore(store);

    const token = signSessionToken(admin);
    res.json({ token, user: toPublicAccount(admin) });
  });

  // Update global AppConfig
  app.put('/api/admin/config', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = readStore();
    const rawCats = Array.isArray(req.body?.enabledCategories) ? req.body.enabledCategories : [];
    const filteredCats = rawCats.filter((c: unknown): c is ObligationCategory =>
      typeof c === 'string' && VALID_CATEGORIES.includes(c as ObligationCategory),
    );
    const enabledCategories: ObligationCategory[] =
      filteredCats.length > 0 ? filteredCats.slice(0, 5) : ['cards'];

    const updated: StoredAppConfig = {
      appName: clampString(req.body?.appName, 60) || 'Gestão Pessoal',
      appSubtitle: clampString(req.body?.appSubtitle, 140),
      environmentTheme: VALID_THEMES.includes(req.body?.environmentTheme)
        ? (req.body.environmentTheme as EnvironmentTheme)
        : store.appConfig.environmentTheme,
      defaultCurrency: VALID_CURRENCIES.includes(req.body?.defaultCurrency)
        ? (req.body.defaultCurrency as CurrencyCode)
        : store.appConfig.defaultCurrency,
      defaultAlertDays: Math.round(clampNumber(req.body?.defaultAlertDays, 0, 60)),
      defaultPayoffStrategy: VALID_STRATEGIES.includes(req.body?.defaultPayoffStrategy)
        ? (req.body.defaultPayoffStrategy as PayoffStrategy)
        : store.appConfig.defaultPayoffStrategy,
      defaultMonthlyBudget: clampNumber(req.body?.defaultMonthlyBudget, 0, 10000000),
      allowSampleDataButton: Boolean(req.body?.allowSampleDataButton),
      enabledCategories,
      maintenanceNotice: clampString(req.body?.maintenanceNotice, 240),
      updatedBy: req.authUser!.id,
      updatedAt: new Date().toISOString(),
    };

    store.appConfig = updated;
    writeStore(store);
    res.json({ appConfig: updated });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Rota da API não encontrada.' });
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Service-Worker-Allowed', '/');
          }
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
