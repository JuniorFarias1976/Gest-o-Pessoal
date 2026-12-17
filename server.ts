import crypto from 'crypto';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import {
  applyWorkspaceRestoreTx,
  createAccount,
  deleteAccountById,
  deleteObligationForOwner,
  deletePaymentForOwner,
  deleteVehicleExpenseForOwner,
  deleteVehicleForOwner,
  findAccountById,
  findAccountByUsernameLower,
  findObligationForOwner,
  findVehicleExpenseForOwner,
  findVehicleForOwner,
  getOrCreateAppConfig,
  getOrCreateUserSettings,
  getWorkspaceForOwner,
  hasAnyAdminAccount,
  insertObligation,
  insertObligationsMany,
  insertVehicle,
  insertVehicleExpense,
  listAllAccounts,
  recordObligationPaymentTx,
  saveAppConfig,
  saveUserSettings,
  updateAccount,
  updateObligation,
  updateVehicle,
  updateVehicleExpense,
  upsertAccountForFirebaseUid,
  type CurrencyCode,
  type EnvironmentTheme,
  type ObligationCategory,
  type ObligationKind,
  type ObligationStatus,
  type PayoffStrategy,
  type StoredAccount,
  type StoredAppConfig,
  type StoredObligation,
  type StoredPayment,
  type StoredUserSettings,
  type StoredVehicle,
  type StoredVehicleExpense,
  type UserRole,
  type VehicleExpenseCategory,
} from './src/db/repository.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

interface AuthenticatedRequest extends Request {
  authUser?: StoredAccount;
}

const PORT = Number(process.env['PORT']) || 3000;
const SESSION_SECRET = process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');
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
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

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
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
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

function parseIsoMs(val: unknown): number {
  if (typeof val !== 'string' || !val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

async function ensureEnvAdminSeededIfConfigured(): Promise<boolean> {
  const hasAdmin = await hasAnyAdminAccount();
  if (hasAdmin) return true;

  const envPassword = process.env['ADMIN_INITIAL_PASSWORD']?.trim();
  if (!envPassword || envPassword.length < 4) {
    return false;
  }

  const now = new Date().toISOString();
  const { salt, hash } = hashPassword(envPassword);
  const adminAcc: StoredAccount = {
    id: `usr_${crypto.randomUUID().replace(/-/g, '')}`,
    uid: null,
    email: '',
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
  await createAccount(adminAcc);
  await getOrCreateUserSettings(adminAcc.id);
  return true;
}

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch((error: unknown) => {
      console.error('API route error:', error);
      if (res.headersSent) return;
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Erro interno no servidor. Tente novamente.';
      res.status(500).json({ error: message });
    });
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sessão não autenticada.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Sessão não autenticada.' });
      return;
    }

    // 1. Standard server-issued username/password Bearer session token
    const claims = verifySessionToken(token);
    if (claims) {
      const account = await findAccountById(claims.sub);
      if (!account || account.tokenVersion !== claims.tv || !account.isActive) {
        res.status(401).json({ error: 'Conta inativa ou sessão revogada.' });
        return;
      }
      req.authUser = account;
      next();
      return;
    }

    // 2. Optional Firebase ID token verification (zero IAM needed via verifyIdToken)
    if (token.split('.').length === 3) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const now = new Date().toISOString();
        const email = (decoded.email ?? '').trim().toLowerCase();
        const baseName = (email.split('@')[0] || `user_${decoded.uid.slice(0, 8)}`)
          .replace(/[^a-zA-Z0-9_.-]/g, '_')
          .slice(0, 32);
        const placeholderPass = hashPassword(crypto.randomBytes(24).toString('hex'));
        const hasAdmin = await hasAnyAdminAccount();
        const account = await upsertAccountForFirebaseUid({
          id: `usr_${crypto.randomUUID().replace(/-/g, '')}`,
          uid: decoded.uid,
          email,
          username: baseName,
          usernameLower: `${baseName.toLowerCase()}_${decoded.uid.slice(0, 6)}`,
          displayName: decoded.name || email || baseName,
          role: hasAdmin ? 'user' : 'admin',
          passwordSalt: placeholderPass.salt,
          passwordHash: placeholderPass.hash,
          now,
        });
        if (!account.isActive) {
          res.status(403).json({ error: 'Esta conta foi desativada pelo administrador.' });
          return;
        }
        req.authUser = account;
        next();
        return;
      } catch {
        // Fall through to 401
      }
    }

    res.status(401).json({ error: 'Sessão expirada ou inválida. Inicie sessão novamente.' });
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(500).json({ error: 'Erro ao validar a sessão. Tente novamente.' });
  }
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
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public auth status endpoint (checks if initial admin setup is needed)
  app.get(
    '/api/auth/status',
    asyncHandler(async (_req, res) => {
      const hasAdmin = await ensureEnvAdminSeededIfConfigured();
      const cfg = await getOrCreateAppConfig();
      res.json({
        needsAdminSetup: !hasAdmin,
        appName: cfg.appName,
        appSubtitle: cfg.appSubtitle,
        environmentTheme: cfg.environmentTheme,
      });
    }),
  );

  // One-time initial Admin setup endpoint (locks permanently once claimed)
  app.post(
    '/api/auth/bootstrap-admin',
    asyncHandler(async (req, res) => {
      const hasAdmin = await ensureEnvAdminSeededIfConfigured();
      if (hasAdmin) {
        res.status(403).json({ error: 'O administrador inicial já foi configurado.' });
        return;
      }

      const username = clampString(req.body?.username || 'Admin', 40);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const displayName = clampString(req.body?.displayName || 'Administrador', 80);

      if (!USERNAME_REGEX.test(username)) {
        res
          .status(400)
          .json({ error: 'Nome de utilizador inválido (2-40 caracteres alfanuméricos, _ . -).' });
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
        uid: null,
        email: '',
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

      await createAccount(adminAcc);
      const cfg = await getOrCreateAppConfig();
      const settings = await getOrCreateUserSettings(adminAcc.id, cfg);
      const token = signSessionToken(adminAcc);

      res.status(201).json({
        token,
        user: toPublicAccount(adminAcc),
        appConfig: cfg,
        settings,
      });
    }),
  );

  // Username + password login (stored securely in Cloud SQL PostgreSQL)
  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      await ensureEnvAdminSeededIfConfigured();
      const username = clampString(req.body?.username, 40).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        res.status(400).json({ error: 'Introduza o utilizador e a palavra-passe.' });
        return;
      }

      const account = await findAccountByUsernameLower(username);
      if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
        res.status(401).json({ error: 'Utilizador ou palavra-passe incorretos.' });
        return;
      }

      if (!account.isActive) {
        res.status(403).json({ error: 'Esta conta foi desativada pelo administrador.' });
        return;
      }

      const cfg = await getOrCreateAppConfig();
      const settings = await getOrCreateUserSettings(account.id, cfg);
      const token = signSessionToken(account);
      res.json({
        token,
        user: toPublicAccount(account),
        appConfig: cfg,
        settings,
      });
    }),
  );

  // Authenticated user's workspace bundle
  app.get(
    '/api/workspace',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const workspace = await getWorkspaceForOwner(userId);
      res.json({
        user: toPublicAccount(req.authUser!),
        ...workspace,
      });
    }),
  );

  // Non-destructive workspace restore / merge (auto-recovery, JSON import, or cross-device sync)
  app.post(
    '/api/workspace/restore',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const now = new Date().toISOString();
      const current = await getWorkspaceForOwner(userId);

      const hadNoData =
        current.obligations.length === 0 &&
        current.payments.length === 0 &&
        current.vehicles.length === 0 &&
        current.vehicleExpenses.length === 0;

      const mergeNewer = req.body?.mergeNewer === true;
      const existingObMap = new Map<string, StoredObligation>(
        current.obligations.map((o) => [o.id, o]),
      );
      const existingPayIds = new Set(current.payments.map((p) => p.id));
      const existingVehMap = new Map<string, StoredVehicle>(
        current.vehicles.map((v) => [v.id, v]),
      );
      const existingVExpMap = new Map<string, StoredVehicleExpense>(
        current.vehicleExpenses.map((ve) => [ve.id, ve]),
      );

      const obligationsToInsert: StoredObligation[] = [];
      const obligationsToUpdate: StoredObligation[] = [];
      const paymentsToInsert: StoredPayment[] = [];
      const vehiclesToInsert: StoredVehicle[] = [];
      const vehiclesToUpdate: StoredVehicle[] = [];
      const vehicleExpensesToInsert: StoredVehicleExpense[] = [];
      const vehicleExpensesToUpdate: StoredVehicleExpense[] = [];

      let addedObligations = 0;
      let addedPayments = 0;
      let addedVehicles = 0;
      let addedVehicleExpenses = 0;

      // 1. Merge obligations
      const incomingObligations = Array.isArray(req.body?.obligations)
        ? req.body.obligations.slice(0, 1000)
        : [];
      for (const raw of incomingObligations) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const rawId =
          typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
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
          const updatedOb: StoredObligation = {
            ...existingOb,
            title,
            provider: clampString(rec.provider, 80),
            category: VALID_CATEGORIES.includes(rec.category as ObligationCategory)
              ? (rec.category as ObligationCategory)
              : existingOb.category,
            kind: VALID_KINDS.includes(rec.kind as ObligationKind)
              ? (rec.kind as ObligationKind)
              : existingOb.kind,
            installmentAmount: clampNumber(rec.installmentAmount, 0.01, 10000000),
            totalAmount: clampNumber(rec.totalAmount, 0, 100000000),
            remainingAmount: clampNumber(rec.remainingAmount, 0, 100000000),
            totalInstallments: Math.round(clampNumber(rec.totalInstallments, 0, 600)),
            paidInstallments: Math.round(clampNumber(rec.paidInstallments, 0, 600)),
            interestRateMonthly: clampNumber(rec.interestRateMonthly, 0, 100),
            nextDueDate:
              typeof rec.nextDueDate === 'string' && DATE_REGEX.test(rec.nextDueDate)
                ? rec.nextDueDate
                : existingOb.nextDueDate,
            alertDaysBefore: Math.round(clampNumber(rec.alertDaysBefore, 0, 60)),
            status: VALID_STATUSES.includes(rec.status as ObligationStatus)
              ? (rec.status as ObligationStatus)
              : existingOb.status,
            notes: clampString(rec.notes, 300),
            updatedAt: incomingUpdatedAt,
          };
          obligationsToUpdate.push(updatedOb);
          existingObMap.set(updatedOb.id, updatedOb);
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
        obligationsToInsert.push(ob);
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
        const rawId =
          typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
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
        paymentsToInsert.push(payment);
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
        const rawId =
          typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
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
          const updatedVeh: StoredVehicle = {
            ...existingVeh,
            name,
            plate: clampString(rec.plate, 20).toUpperCase(),
            year,
            notes: clampString(rec.notes, 300),
            updatedAt: incomingUpdatedAt,
          };
          vehiclesToUpdate.push(updatedVeh);
          existingVehMap.set(updatedVeh.id, updatedVeh);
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
        vehiclesToInsert.push(vehicle);
        existingVehMap.set(vehicle.id, vehicle);
        addedVehicles += 1;
      }

      // 4. Merge vehicle expenses
      const incomingVehicleExpenses = Array.isArray(req.body?.vehicleExpenses)
        ? req.body.vehicleExpenses.slice(0, 2000)
        : [];
      for (const raw of incomingVehicleExpenses) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const rawId =
          typeof rec.id === 'string' && SAFE_ID_REGEX.test(rec.id)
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
          const updatedExp: StoredVehicleExpense = {
            ...existingVExp,
            vehicleId,
            category,
            title,
            provider: clampString(rec.provider, 80),
            amount: clampNumber(rec.amount, 0.01, 10000000),
            date:
              typeof rec.date === 'string' && DATE_REGEX.test(rec.date)
                ? rec.date
                : existingVExp.date,
            dueDate:
              typeof rec.dueDate === 'string' && DATE_REGEX.test(rec.dueDate) ? rec.dueDate : '',
            isPaid,
            odometerKm: Math.round(clampNumber(rec.odometerKm, 0, 5000000)),
            downPayment,
            totalInstallments,
            paidInstallments,
            notes: clampString(rec.notes, 300),
            updatedAt: incomingUpdatedAt,
          };
          vehicleExpensesToUpdate.push(updatedExp);
          existingVExpMap.set(updatedExp.id, updatedExp);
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
        vehicleExpensesToInsert.push(expense);
        existingVExpMap.set(expense.id, expense);
        addedVehicleExpenses += 1;
      }

      // 5. Merge settings
      let settingsToSave: StoredUserSettings | undefined;
      const incomingSettings = req.body?.settings as Partial<StoredUserSettings> | undefined;
      const shouldMergeSettings =
        Boolean(incomingSettings && typeof incomingSettings === 'object') &&
        (hadNoData ||
          req.body?.overwriteSettings === true ||
          (mergeNewer &&
            parseIsoMs(incomingSettings?.updatedAt) > parseIsoMs(current.settings.updatedAt)));
      if (shouldMergeSettings && incomingSettings) {
        settingsToSave = {
          ownerId: userId,
          monthlyBudget: clampNumber(
            incomingSettings.monthlyBudget ?? current.settings.monthlyBudget,
            0,
            10000000,
          ),
          payoffStrategy: VALID_STRATEGIES.includes(
            incomingSettings.payoffStrategy as PayoffStrategy,
          )
            ? (incomingSettings.payoffStrategy as PayoffStrategy)
            : current.settings.payoffStrategy,
          defaultAlertDays: Math.round(
            clampNumber(
              incomingSettings.defaultAlertDays ?? current.settings.defaultAlertDays,
              0,
              60,
            ),
          ),
          currency: VALID_CURRENCIES.includes(incomingSettings.currency as CurrencyCode)
            ? (incomingSettings.currency as CurrencyCode)
            : current.settings.currency,
          updatedAt:
            typeof incomingSettings.updatedAt === 'string' && incomingSettings.updatedAt
              ? incomingSettings.updatedAt
              : now,
        };
      }

      if (
        obligationsToInsert.length > 0 ||
        obligationsToUpdate.length > 0 ||
        paymentsToInsert.length > 0 ||
        vehiclesToInsert.length > 0 ||
        vehiclesToUpdate.length > 0 ||
        vehicleExpensesToInsert.length > 0 ||
        vehicleExpensesToUpdate.length > 0 ||
        settingsToSave
      ) {
        await applyWorkspaceRestoreTx({
          ownerId: userId,
          obligationsToInsert,
          obligationsToUpdate,
          paymentsToInsert,
          vehiclesToInsert,
          vehiclesToUpdate,
          vehicleExpensesToInsert,
          vehicleExpensesToUpdate,
          settingsToSave,
        });
      }

      const fresh = await getWorkspaceForOwner(userId);
      res.json({
        restored: {
          obligations: addedObligations,
          payments: addedPayments,
          vehicles: addedVehicles,
          vehicleExpenses: addedVehicleExpenses,
        },
        workspace: {
          user: toPublicAccount(req.authUser!),
          ...fresh,
        },
      });
    }),
  );

  // Update own password
  app.put(
    '/api/auth/password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.length < 4 || newPassword.length > 100) {
        res.status(400).json({ error: 'A nova palavra-passe deve ter entre 4 e 100 caracteres.' });
        return;
      }

      const account = await findAccountById(req.authUser!.id);
      if (!account || !verifyPassword(currentPassword, account.passwordSalt, account.passwordHash)) {
        res.status(401).json({ error: 'Palavra-passe atual incorreta.' });
        return;
      }

      const { salt, hash } = hashPassword(newPassword);
      account.passwordSalt = salt;
      account.passwordHash = hash;
      account.tokenVersion += 1;
      account.updatedAt = new Date().toISOString();
      await updateAccount(account);

      const token = signSessionToken(account);
      res.json({ token, user: toPublicAccount(account) });
    }),
  );

  // Update personal plan settings
  app.put(
    '/api/settings',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const current = await getOrCreateUserSettings(userId);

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

      await saveUserSettings(updated);
      res.json({ settings: updated });
    }),
  );

  // Create obligation
  app.post(
    '/api/obligations',
    requireAuth,
    asyncHandler(async (req, res) => {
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

      await insertObligation(ob);
      res.status(201).json({ obligation: ob });
    }),
  );

  // Update obligation
  app.put(
    '/api/obligations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const ob = await findObligationForOwner(userId, String(req.params.id));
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

      await updateObligation(ob);
      res.json({ obligation: ob });
    }),
  );

  // Delete obligation
  app.delete(
    '/api/obligations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const deleted = await deleteObligationForOwner(req.authUser!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Compromisso não encontrado.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  // Record payment on an obligation (atomic transaction)
  app.post(
    '/api/obligations/:id/pay',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const ob = await findObligationForOwner(userId, String(req.params.id));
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

      await recordObligationPaymentTx(ob, payment);
      res.status(201).json({ obligation: ob, payment });
    }),
  );

  // Seed sample obligations for current user
  app.post(
    '/api/obligations/seed-samples',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cfg = await getOrCreateAppConfig();
      if (!cfg.allowSampleDataButton) {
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

      await insertObligationsMany(created);
      res.status(201).json({ obligations: created });
    }),
  );

  // Delete payment record
  app.delete(
    '/api/payments/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const deleted = await deletePaymentForOwner(req.authUser!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Registo de pagamento não encontrado.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  // --- VEHICLE ROUTES ---
  app.post(
    '/api/vehicles',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const name = clampString(req.body?.name, 80);
      if (!name) {
        res.status(400).json({ error: 'Indique a marca/modelo do veículo.' });
        return;
      }

      const plate = clampString(req.body?.plate, 20).toUpperCase();
      const rawYear = Number(req.body?.year);
      const year =
        Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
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

      await insertVehicle(vehicle);
      res.status(201).json({ vehicle });
    }),
  );

  app.put(
    '/api/vehicles/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const vehicle = await findVehicleForOwner(userId, String(req.params.id));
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
      vehicle.year =
        Number.isFinite(rawYear) && rawYear >= 1950 && rawYear <= 2100 ? Math.round(rawYear) : 0;
      vehicle.notes = clampString(req.body?.notes, 300);
      vehicle.updatedAt = new Date().toISOString();

      await updateVehicle(vehicle);
      res.json({ vehicle });
    }),
  );

  app.delete(
    '/api/vehicles/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const deleted = await deleteVehicleForOwner(req.authUser!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Veículo não encontrado.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/vehicle-expenses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const vehicleId = clampString(req.body?.vehicleId, 64);
      const parentVehicle = await findVehicleForOwner(userId, vehicleId);
      if (!parentVehicle) {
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

      await insertVehicleExpense(expense);
      res.status(201).json({ expense });
    }),
  );

  app.put(
    '/api/vehicle-expenses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const expense = await findVehicleExpenseForOwner(userId, String(req.params.id));
      if (!expense) {
        res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
        return;
      }

      const vehicleId = clampString(req.body?.vehicleId, 64) || expense.vehicleId;
      const parentVehicle = await findVehicleForOwner(userId, vehicleId);
      if (!parentVehicle) {
        res.status(404).json({ error: 'Veículo selecionado não encontrado.' });
        return;
      }

      const title = clampString(req.body?.title, 100);
      if (!title) {
        res.status(400).json({ error: 'Indique a descrição do gasto.' });
        return;
      }

      const nextCategory: VehicleExpenseCategory = VALID_VEHICLE_CATEGORIES.includes(
        req.body?.category,
      )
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

      await updateVehicleExpense(expense);
      res.json({ expense });
    }),
  );

  app.post(
    '/api/vehicle-expenses/:id/pay-installment',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const expense = await findVehicleExpenseForOwner(userId, String(req.params.id));
      if (!expense) {
        res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
        return;
      }
      if (expense.category !== 'installment' || expense.totalInstallments <= 0) {
        res
          .status(400)
          .json({ error: 'Este registo não tem prestações contratadas para abater.' });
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
      await updateVehicleExpense(expense);
      res.json({ expense });
    }),
  );

  app.patch(
    '/api/vehicle-expenses/:id/toggle-paid',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const expense = await findVehicleExpenseForOwner(userId, String(req.params.id));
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
      await updateVehicleExpense(expense);
      res.json({ expense });
    }),
  );

  app.delete(
    '/api/vehicle-expenses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const deleted = await deleteVehicleExpenseForOwner(req.authUser!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Gasto de veículo não encontrado.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  // --- ADMIN ROUTES ---
  app.get(
    '/api/admin/users',
    requireAuth,
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const accounts = await listAllAccounts();
      const users = accounts
        .map(toPublicAccount)
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
          return a.displayName.localeCompare(b.displayName);
        });
      res.json({ users });
    }),
  );

  app.post(
    '/api/admin/users',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const username = clampString(req.body?.username, 40);
      const displayName = clampString(req.body?.displayName, 80) || username;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'user';
      const isActive = req.body?.isActive !== false;

      if (!USERNAME_REGEX.test(username)) {
        res
          .status(400)
          .json({ error: 'Nome de utilizador inválido (use 2-40 letras, números, _ . -).' });
        return;
      }
      if (password.length < 4 || password.length > 100) {
        res.status(400).json({ error: 'A palavra-passe inicial deve ter entre 4 e 100 caracteres.' });
        return;
      }

      const usernameLower = username.toLowerCase();
      const existing = await findAccountByUsernameLower(usernameLower);
      if (existing) {
        res.status(409).json({ error: 'Já existe uma conta com este nome de utilizador.' });
        return;
      }

      const now = new Date().toISOString();
      const { salt, hash } = hashPassword(password);
      const newAccount: StoredAccount = {
        id: `usr_${crypto.randomUUID().replace(/-/g, '')}`,
        uid: null,
        email: '',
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

      await createAccount(newAccount);
      await getOrCreateUserSettings(newAccount.id);

      res.status(201).json({ user: toPublicAccount(newAccount) });
    }),
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const accounts = await listAllAccounts();
      const target = accounts.find((a) => a.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Conta não encontrada.' });
        return;
      }

      const nextRole: UserRole =
        req.body?.role === 'admin' ? 'admin' : req.body?.role === 'user' ? 'user' : target.role;
      const nextActive =
        typeof req.body?.isActive === 'boolean' ? req.body.isActive : target.isActive;

      const activeAdmins = accounts.filter((a) => a.role === 'admin' && a.isActive);
      const wouldRemoveLastAdmin =
        target.role === 'admin' &&
        target.isActive &&
        (nextRole !== 'admin' || !nextActive) &&
        activeAdmins.length <= 1;

      if (wouldRemoveLastAdmin) {
        res
          .status(400)
          .json({ error: 'Deve existir pelo menos um administrador ativo no sistema.' });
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
        if (accounts.some((a) => a.id !== target.id && a.usernameLower === lower)) {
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
      await updateAccount(target);

      res.json({ user: toPublicAccount(target) });
    }),
  );

  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      if (req.params.id === req.authUser!.id) {
        res.status(400).json({ error: 'Não pode eliminar a sua própria conta ativa.' });
        return;
      }
      const accounts = await listAllAccounts();
      const target = accounts.find((a) => a.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Conta não encontrada.' });
        return;
      }
      const activeAdmins = accounts.filter((a) => a.role === 'admin' && a.isActive);
      if (target.role === 'admin' && target.isActive && activeAdmins.length <= 1) {
        res.status(400).json({ error: 'Não é possível eliminar o único administrador ativo.' });
        return;
      }

      await deleteAccountById(target.id);
      res.json({ ok: true });
    }),
  );

  // Admin redefines own username & password
  app.put(
    '/api/admin/credentials',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const accounts = await listAllAccounts();
      const admin = accounts.find((a) => a.id === req.authUser!.id);
      if (!admin) {
        res.status(404).json({ error: 'Administrador não encontrado.' });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      if (!verifyPassword(currentPassword, admin.passwordSalt, admin.passwordHash)) {
        res.status(401).json({ error: 'Palavra-passe atual incorreta.' });
        return;
      }

      const newUsername = clampString(req.body?.newUsername || admin.username, 40);
      if (!USERNAME_REGEX.test(newUsername)) {
        res
          .status(400)
          .json({ error: 'Novo nome de utilizador inválido (2-40 caracteres, sem espaços).' });
        return;
      }
      const lower = newUsername.toLowerCase();
      if (accounts.some((a) => a.id !== admin.id && a.usernameLower === lower)) {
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
      await updateAccount(admin);

      const token = signSessionToken(admin);
      res.json({ token, user: toPublicAccount(admin) });
    }),
  );

  // Update global AppConfig
  app.put(
    '/api/admin/config',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const current = await getOrCreateAppConfig();
      const rawCats = Array.isArray(req.body?.enabledCategories) ? req.body.enabledCategories : [];
      const filteredCats = rawCats.filter(
        (c: unknown): c is ObligationCategory =>
          typeof c === 'string' && VALID_CATEGORIES.includes(c as ObligationCategory),
      );
      const enabledCategories: ObligationCategory[] =
        filteredCats.length > 0 ? filteredCats.slice(0, 5) : ['cards'];

      const updated: StoredAppConfig = {
        appName: clampString(req.body?.appName, 60) || 'Gestão Pessoal',
        appSubtitle: clampString(req.body?.appSubtitle, 140),
        environmentTheme: VALID_THEMES.includes(req.body?.environmentTheme)
          ? (req.body.environmentTheme as EnvironmentTheme)
          : current.environmentTheme,
        defaultCurrency: VALID_CURRENCIES.includes(req.body?.defaultCurrency)
          ? (req.body.defaultCurrency as CurrencyCode)
          : current.defaultCurrency,
        defaultAlertDays: Math.round(clampNumber(req.body?.defaultAlertDays, 0, 60)),
        defaultPayoffStrategy: VALID_STRATEGIES.includes(req.body?.defaultPayoffStrategy)
          ? (req.body.defaultPayoffStrategy as PayoffStrategy)
          : current.defaultPayoffStrategy,
        defaultMonthlyBudget: clampNumber(req.body?.defaultMonthlyBudget, 0, 10000000),
        allowSampleDataButton: Boolean(req.body?.allowSampleDataButton),
        enabledCategories,
        maintenanceNotice: clampString(req.body?.maintenanceNotice, 240),
        updatedBy: req.authUser!.id,
        updatedAt: new Date().toISOString(),
      };

      await saveAppConfig(updated);
      res.json({ appConfig: updated });
    }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Rota da API não encontrada.' });
  });

  // Vite middleware in development, static dist in production
  if (process.env['NODE_ENV'] === 'production') {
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
