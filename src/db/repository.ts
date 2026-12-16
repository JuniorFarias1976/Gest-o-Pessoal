import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appConfig as appConfigTable,
  obligations as obligationsTable,
  payments as paymentsTable,
  userSettings as userSettingsTable,
  users as usersTable,
  vehicleExpenses as vehicleExpensesTable,
  vehicles as vehiclesTable,
} from './schema.ts';

export type ObligationCategory = 'cards' | 'gym' | 'telecom' | 'financing' | 'other';
export type ObligationKind = 'installment' | 'card_debt' | 'recurring';
export type ObligationStatus = 'active' | 'paid_off' | 'paused';
export type PayoffStrategy = 'avalanche' | 'snowball' | 'due_date';
export type CurrencyCode = 'EUR' | 'BRL' | 'USD';
export type UserRole = 'user' | 'admin';
export type EnvironmentTheme = 'classic' | 'executive';
export type VehicleExpenseCategory =
  | 'iuc'
  | 'inspection'
  | 'insurance'
  | 'installment'
  | 'workshop'
  | 'fuel'
  | 'tolls'
  | 'other';

export interface StoredAccount {
  id: string;
  uid: string | null;
  email: string;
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

export interface StoredAppConfig {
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

export interface StoredUserSettings {
  ownerId: string;
  monthlyBudget: number;
  payoffStrategy: PayoffStrategy;
  defaultAlertDays: number;
  currency: CurrencyCode;
  updatedAt: string;
}

export interface StoredObligation {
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

export interface StoredPayment {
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

export interface StoredVehicle {
  id: string;
  ownerId: string;
  name: string;
  plate: string;
  year: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredVehicleExpense {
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

const VALID_CATEGORIES: ObligationCategory[] = ['cards', 'gym', 'telecom', 'financing', 'other'];
const VALID_THEMES: EnvironmentTheme[] = ['classic', 'executive'];
const VALID_CURRENCIES: CurrencyCode[] = ['EUR', 'BRL', 'USD'];
const VALID_STRATEGIES: PayoffStrategy[] = ['avalanche', 'snowball', 'due_date'];
const VALID_KINDS: ObligationKind[] = ['installment', 'card_debt', 'recurring'];
const VALID_STATUSES: ObligationStatus[] = ['active', 'paid_off', 'paused'];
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

export function defaultAppConfig(): StoredAppConfig {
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

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Erro ao aceder à base de dados. Tente novamente.', { cause: error });
}

function mapAppConfigRow(row: typeof appConfigTable.$inferSelect): StoredAppConfig {
  const rawCats = Array.isArray(row.enabledCategories) ? row.enabledCategories : [];
  const filteredCats = rawCats.filter((c): c is ObligationCategory =>
    VALID_CATEGORIES.includes(c as ObligationCategory),
  );
  return {
    appName: row.appName,
    appSubtitle: row.appSubtitle,
    environmentTheme: VALID_THEMES.includes(row.environmentTheme as EnvironmentTheme)
      ? (row.environmentTheme as EnvironmentTheme)
      : 'executive',
    defaultCurrency: VALID_CURRENCIES.includes(row.defaultCurrency as CurrencyCode)
      ? (row.defaultCurrency as CurrencyCode)
      : 'EUR',
    defaultAlertDays: row.defaultAlertDays,
    defaultPayoffStrategy: VALID_STRATEGIES.includes(row.defaultPayoffStrategy as PayoffStrategy)
      ? (row.defaultPayoffStrategy as PayoffStrategy)
      : 'avalanche',
    defaultMonthlyBudget: row.defaultMonthlyBudget,
    allowSampleDataButton: row.allowSampleDataButton,
    enabledCategories: filteredCats.length > 0 ? filteredCats : ['cards'],
    maintenanceNotice: row.maintenanceNotice,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

function mapUserRow(row: typeof usersTable.$inferSelect): StoredAccount {
  return {
    id: row.id,
    uid: row.uid ?? null,
    email: row.email,
    username: row.username,
    usernameLower: row.usernameLower,
    displayName: row.displayName,
    role: row.role === 'admin' ? 'admin' : 'user',
    isActive: row.isActive,
    passwordSalt: row.passwordSalt,
    passwordHash: row.passwordHash,
    tokenVersion: row.tokenVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapSettingsRow(row: typeof userSettingsTable.$inferSelect): StoredUserSettings {
  return {
    ownerId: row.ownerId,
    monthlyBudget: row.monthlyBudget,
    payoffStrategy: VALID_STRATEGIES.includes(row.payoffStrategy as PayoffStrategy)
      ? (row.payoffStrategy as PayoffStrategy)
      : 'avalanche',
    defaultAlertDays: row.defaultAlertDays,
    currency: VALID_CURRENCIES.includes(row.currency as CurrencyCode)
      ? (row.currency as CurrencyCode)
      : 'EUR',
    updatedAt: row.updatedAt,
  };
}

function mapObligationRow(row: typeof obligationsTable.$inferSelect): StoredObligation {
  return {
    id: row.id,
    ownerId: row.ownerId,
    title: row.title,
    provider: row.provider,
    category: VALID_CATEGORIES.includes(row.category as ObligationCategory)
      ? (row.category as ObligationCategory)
      : 'cards',
    kind: VALID_KINDS.includes(row.kind as ObligationKind)
      ? (row.kind as ObligationKind)
      : 'installment',
    installmentAmount: row.installmentAmount,
    totalAmount: row.totalAmount,
    remainingAmount: row.remainingAmount,
    totalInstallments: row.totalInstallments,
    paidInstallments: row.paidInstallments,
    interestRateMonthly: row.interestRateMonthly,
    nextDueDate: row.nextDueDate,
    alertDaysBefore: row.alertDaysBefore,
    status: VALID_STATUSES.includes(row.status as ObligationStatus)
      ? (row.status as ObligationStatus)
      : 'active',
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapPaymentRow(row: typeof paymentsTable.$inferSelect): StoredPayment {
  return {
    id: row.id,
    ownerId: row.ownerId,
    obligationId: row.obligationId,
    obligationTitle: row.obligationTitle,
    category: VALID_CATEGORIES.includes(row.category as ObligationCategory)
      ? (row.category as ObligationCategory)
      : 'other',
    amount: row.amount,
    paidDate: row.paidDate,
    installmentNumber: row.installmentNumber,
    note: row.note,
    createdAt: row.createdAt,
  };
}

function mapVehicleRow(row: typeof vehiclesTable.$inferSelect): StoredVehicle {
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    plate: row.plate,
    year: row.year,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapVehicleExpenseRow(row: typeof vehicleExpensesTable.$inferSelect): StoredVehicleExpense {
  return {
    id: row.id,
    ownerId: row.ownerId,
    vehicleId: row.vehicleId,
    category: VALID_VEHICLE_CATEGORIES.includes(row.category as VehicleExpenseCategory)
      ? (row.category as VehicleExpenseCategory)
      : 'other',
    title: row.title,
    provider: row.provider,
    amount: row.amount,
    date: row.date,
    dueDate: row.dueDate,
    isPaid: row.isPaid,
    odometerKm: row.odometerKm,
    downPayment: row.downPayment,
    totalInstallments: row.totalInstallments,
    paidInstallments: row.paidInstallments,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// --- AppConfig ---
export async function getOrCreateAppConfig(): Promise<StoredAppConfig> {
  try {
    const rows = await db
      .select()
      .from(appConfigTable)
      .where(eq(appConfigTable.id, 'global'))
      .limit(1);
    if (rows[0]) {
      return mapAppConfigRow(rows[0]);
    }
    const def = defaultAppConfig();
    await db
      .insert(appConfigTable)
      .values({
        id: 'global',
        ...def,
      })
      .onConflictDoNothing({ target: appConfigTable.id });
    const fresh = await db
      .select()
      .from(appConfigTable)
      .where(eq(appConfigTable.id, 'global'))
      .limit(1);
    return fresh[0] ? mapAppConfigRow(fresh[0]) : def;
  } catch (error) {
    wrapDbError('getOrCreateAppConfig', error);
  }
}

export async function saveAppConfig(cfg: StoredAppConfig): Promise<StoredAppConfig> {
  try {
    await db
      .insert(appConfigTable)
      .values({ id: 'global', ...cfg })
      .onConflictDoUpdate({
        target: appConfigTable.id,
        set: { ...cfg },
      });
    return cfg;
  } catch (error) {
    wrapDbError('saveAppConfig', error);
  }
}

// --- Users / Accounts ---
export async function listAllAccounts(): Promise<StoredAccount[]> {
  try {
    const rows = await db.select().from(usersTable);
    return rows.map(mapUserRow);
  } catch (error) {
    wrapDbError('listAllAccounts', error);
  }
}

export async function hasAnyAdminAccount(): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.role, 'admin'))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    wrapDbError('hasAnyAdminAccount', error);
  }
}

export async function findAccountById(id: string): Promise<StoredAccount | null> {
  try {
    const rows = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findAccountById', error);
  }
}

export async function findAccountByUsernameLower(
  usernameLower: string,
): Promise<StoredAccount | null> {
  try {
    const rows = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.usernameLower, usernameLower))
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findAccountByUsernameLower', error);
  }
}

export async function upsertAccountForFirebaseUid(params: {
  id: string;
  uid: string;
  email: string;
  username: string;
  usernameLower: string;
  displayName: string;
  role: UserRole;
  passwordSalt: string;
  passwordHash: string;
  now: string;
}): Promise<StoredAccount> {
  try {
    const rows = await db
      .insert(usersTable)
      .values({
        id: params.id,
        uid: params.uid,
        email: params.email,
        username: params.username,
        usernameLower: params.usernameLower,
        displayName: params.displayName,
        role: params.role,
        isActive: true,
        passwordSalt: params.passwordSalt,
        passwordHash: params.passwordHash,
        tokenVersion: 1,
        createdAt: params.now,
        updatedAt: params.now,
      })
      .onConflictDoUpdate({
        target: usersTable.uid,
        set: {
          email: params.email,
          updatedAt: params.now,
        },
      })
      .returning();
    return mapUserRow(rows[0]);
  } catch (error) {
    wrapDbError('upsertAccountForFirebaseUid', error);
  }
}

export async function createAccount(account: StoredAccount): Promise<StoredAccount> {
  try {
    await db.insert(usersTable).values({
      id: account.id,
      uid: account.uid,
      email: account.email,
      username: account.username,
      usernameLower: account.usernameLower,
      displayName: account.displayName,
      role: account.role,
      isActive: account.isActive,
      passwordSalt: account.passwordSalt,
      passwordHash: account.passwordHash,
      tokenVersion: account.tokenVersion,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    });
    return account;
  } catch (error) {
    wrapDbError('createAccount', error);
  }
}

export async function updateAccount(account: StoredAccount): Promise<StoredAccount> {
  try {
    await db
      .update(usersTable)
      .set({
        email: account.email,
        username: account.username,
        usernameLower: account.usernameLower,
        displayName: account.displayName,
        role: account.role,
        isActive: account.isActive,
        passwordSalt: account.passwordSalt,
        passwordHash: account.passwordHash,
        tokenVersion: account.tokenVersion,
        updatedAt: account.updatedAt,
      })
      .where(eq(usersTable.id, account.id));
    return account;
  } catch (error) {
    wrapDbError('updateAccount', error);
  }
}

export async function deleteAccountById(id: string): Promise<void> {
  try {
    await db.delete(usersTable).where(eq(usersTable.id, id));
  } catch (error) {
    wrapDbError('deleteAccountById', error);
  }
}

// --- Settings ---
export async function getOrCreateUserSettings(
  ownerId: string,
  appCfg?: StoredAppConfig,
): Promise<StoredUserSettings> {
  try {
    const rows = await db
      .select()
      .from(userSettingsTable)
      .where(eq(userSettingsTable.ownerId, ownerId))
      .limit(1);
    if (rows[0]) {
      return mapSettingsRow(rows[0]);
    }
    const cfg = appCfg ?? (await getOrCreateAppConfig());
    const initial: StoredUserSettings = {
      ownerId,
      monthlyBudget: cfg.defaultMonthlyBudget,
      payoffStrategy: cfg.defaultPayoffStrategy,
      defaultAlertDays: cfg.defaultAlertDays,
      currency: cfg.defaultCurrency,
      updatedAt: new Date().toISOString(),
    };
    await db
      .insert(userSettingsTable)
      .values(initial)
      .onConflictDoNothing({ target: userSettingsTable.ownerId });
    const fresh = await db
      .select()
      .from(userSettingsTable)
      .where(eq(userSettingsTable.ownerId, ownerId))
      .limit(1);
    return fresh[0] ? mapSettingsRow(fresh[0]) : initial;
  } catch (error) {
    wrapDbError('getOrCreateUserSettings', error);
  }
}

export async function saveUserSettings(settings: StoredUserSettings): Promise<StoredUserSettings> {
  try {
    await db
      .insert(userSettingsTable)
      .values(settings)
      .onConflictDoUpdate({
        target: userSettingsTable.ownerId,
        set: {
          monthlyBudget: settings.monthlyBudget,
          payoffStrategy: settings.payoffStrategy,
          defaultAlertDays: settings.defaultAlertDays,
          currency: settings.currency,
          updatedAt: settings.updatedAt,
        },
      });
    return settings;
  } catch (error) {
    wrapDbError('saveUserSettings', error);
  }
}

// --- Workspace Read ---
export async function getWorkspaceForOwner(ownerId: string): Promise<{
  appConfig: StoredAppConfig;
  settings: StoredUserSettings;
  obligations: StoredObligation[];
  payments: StoredPayment[];
  vehicles: StoredVehicle[];
  vehicleExpenses: StoredVehicleExpense[];
}> {
  try {
    const appCfg = await getOrCreateAppConfig();
    const [settings, obRows, payRows, vehRows, vExpRows] = await Promise.all([
      getOrCreateUserSettings(ownerId, appCfg),
      db
        .select()
        .from(obligationsTable)
        .where(eq(obligationsTable.ownerId, ownerId))
        .orderBy(asc(obligationsTable.nextDueDate)),
      db
        .select()
        .from(paymentsTable)
        .where(eq(paymentsTable.ownerId, ownerId))
        .orderBy(desc(paymentsTable.paidDate)),
      db
        .select()
        .from(vehiclesTable)
        .where(eq(vehiclesTable.ownerId, ownerId))
        .orderBy(asc(vehiclesTable.name)),
      db
        .select()
        .from(vehicleExpensesTable)
        .where(eq(vehicleExpensesTable.ownerId, ownerId))
        .orderBy(desc(vehicleExpensesTable.date)),
    ]);

    return {
      appConfig: appCfg,
      settings,
      obligations: obRows.map(mapObligationRow),
      payments: payRows.map(mapPaymentRow),
      vehicles: vehRows.map(mapVehicleRow),
      vehicleExpenses: vExpRows.map(mapVehicleExpenseRow),
    };
  } catch (error) {
    wrapDbError('getWorkspaceForOwner', error);
  }
}

// --- Obligations ---
export async function findObligationForOwner(
  ownerId: string,
  id: string,
): Promise<StoredObligation | null> {
  try {
    const rows = await db
      .select()
      .from(obligationsTable)
      .where(and(eq(obligationsTable.id, id), eq(obligationsTable.ownerId, ownerId)))
      .limit(1);
    return rows[0] ? mapObligationRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findObligationForOwner', error);
  }
}

export async function insertObligation(ob: StoredObligation): Promise<StoredObligation> {
  try {
    await db.insert(obligationsTable).values(ob);
    return ob;
  } catch (error) {
    wrapDbError('insertObligation', error);
  }
}

export async function insertObligationsMany(list: StoredObligation[]): Promise<void> {
  if (list.length === 0) return;
  try {
    await db.insert(obligationsTable).values(list);
  } catch (error) {
    wrapDbError('insertObligationsMany', error);
  }
}

export async function updateObligation(ob: StoredObligation): Promise<StoredObligation> {
  try {
    await db
      .update(obligationsTable)
      .set({
        title: ob.title,
        provider: ob.provider,
        category: ob.category,
        kind: ob.kind,
        installmentAmount: ob.installmentAmount,
        totalAmount: ob.totalAmount,
        remainingAmount: ob.remainingAmount,
        totalInstallments: ob.totalInstallments,
        paidInstallments: ob.paidInstallments,
        interestRateMonthly: ob.interestRateMonthly,
        nextDueDate: ob.nextDueDate,
        alertDaysBefore: ob.alertDaysBefore,
        status: ob.status,
        notes: ob.notes,
        updatedAt: ob.updatedAt,
      })
      .where(and(eq(obligationsTable.id, ob.id), eq(obligationsTable.ownerId, ob.ownerId)));
    return ob;
  } catch (error) {
    wrapDbError('updateObligation', error);
  }
}

export async function deleteObligationForOwner(ownerId: string, id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(obligationsTable)
      .where(and(eq(obligationsTable.id, id), eq(obligationsTable.ownerId, ownerId)))
      .returning({ id: obligationsTable.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteObligationForOwner', error);
  }
}

export async function recordObligationPaymentTx(
  ob: StoredObligation,
  payment: StoredPayment,
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(obligationsTable)
        .set({
          remainingAmount: ob.remainingAmount,
          paidInstallments: ob.paidInstallments,
          nextDueDate: ob.nextDueDate,
          status: ob.status,
          updatedAt: ob.updatedAt,
        })
        .where(and(eq(obligationsTable.id, ob.id), eq(obligationsTable.ownerId, ob.ownerId)));
      await tx.insert(paymentsTable).values(payment);
    });
  } catch (error) {
    wrapDbError('recordObligationPaymentTx', error);
  }
}

export async function deletePaymentForOwner(ownerId: string, id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(paymentsTable)
      .where(and(eq(paymentsTable.id, id), eq(paymentsTable.ownerId, ownerId)))
      .returning({ id: paymentsTable.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deletePaymentForOwner', error);
  }
}

// --- Vehicles ---
export async function findVehicleForOwner(
  ownerId: string,
  id: string,
): Promise<StoredVehicle | null> {
  try {
    const rows = await db
      .select()
      .from(vehiclesTable)
      .where(and(eq(vehiclesTable.id, id), eq(vehiclesTable.ownerId, ownerId)))
      .limit(1);
    return rows[0] ? mapVehicleRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findVehicleForOwner', error);
  }
}

export async function insertVehicle(vehicle: StoredVehicle): Promise<StoredVehicle> {
  try {
    await db.insert(vehiclesTable).values(vehicle);
    return vehicle;
  } catch (error) {
    wrapDbError('insertVehicle', error);
  }
}

export async function updateVehicle(vehicle: StoredVehicle): Promise<StoredVehicle> {
  try {
    await db
      .update(vehiclesTable)
      .set({
        name: vehicle.name,
        plate: vehicle.plate,
        year: vehicle.year,
        notes: vehicle.notes,
        updatedAt: vehicle.updatedAt,
      })
      .where(and(eq(vehiclesTable.id, vehicle.id), eq(vehiclesTable.ownerId, vehicle.ownerId)));
    return vehicle;
  } catch (error) {
    wrapDbError('updateVehicle', error);
  }
}

export async function deleteVehicleForOwner(ownerId: string, id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(vehiclesTable)
      .where(and(eq(vehiclesTable.id, id), eq(vehiclesTable.ownerId, ownerId)))
      .returning({ id: vehiclesTable.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteVehicleForOwner', error);
  }
}

// --- Vehicle Expenses ---
export async function findVehicleExpenseForOwner(
  ownerId: string,
  id: string,
): Promise<StoredVehicleExpense | null> {
  try {
    const rows = await db
      .select()
      .from(vehicleExpensesTable)
      .where(and(eq(vehicleExpensesTable.id, id), eq(vehicleExpensesTable.ownerId, ownerId)))
      .limit(1);
    return rows[0] ? mapVehicleExpenseRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findVehicleExpenseForOwner', error);
  }
}

export async function insertVehicleExpense(
  expense: StoredVehicleExpense,
): Promise<StoredVehicleExpense> {
  try {
    await db.insert(vehicleExpensesTable).values(expense);
    return expense;
  } catch (error) {
    wrapDbError('insertVehicleExpense', error);
  }
}

export async function updateVehicleExpense(
  expense: StoredVehicleExpense,
): Promise<StoredVehicleExpense> {
  try {
    await db
      .update(vehicleExpensesTable)
      .set({
        vehicleId: expense.vehicleId,
        category: expense.category,
        title: expense.title,
        provider: expense.provider,
        amount: expense.amount,
        date: expense.date,
        dueDate: expense.dueDate,
        isPaid: expense.isPaid,
        odometerKm: expense.odometerKm,
        downPayment: expense.downPayment,
        totalInstallments: expense.totalInstallments,
        paidInstallments: expense.paidInstallments,
        notes: expense.notes,
        updatedAt: expense.updatedAt,
      })
      .where(
        and(eq(vehicleExpensesTable.id, expense.id), eq(vehicleExpensesTable.ownerId, expense.ownerId)),
      );
    return expense;
  } catch (error) {
    wrapDbError('updateVehicleExpense', error);
  }
}

export async function deleteVehicleExpenseForOwner(ownerId: string, id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(vehicleExpensesTable)
      .where(and(eq(vehicleExpensesTable.id, id), eq(vehicleExpensesTable.ownerId, ownerId)))
      .returning({ id: vehicleExpensesTable.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteVehicleExpenseForOwner', error);
  }
}

// --- Transactional Non-Destructive Restore / Merge ---
export async function applyWorkspaceRestoreTx(params: {
  ownerId: string;
  obligationsToInsert: StoredObligation[];
  obligationsToUpdate: StoredObligation[];
  paymentsToInsert: StoredPayment[];
  vehiclesToInsert: StoredVehicle[];
  vehiclesToUpdate: StoredVehicle[];
  vehicleExpensesToInsert: StoredVehicleExpense[];
  vehicleExpensesToUpdate: StoredVehicleExpense[];
  settingsToSave?: StoredUserSettings;
}): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      if (params.obligationsToInsert.length > 0) {
        await tx
          .insert(obligationsTable)
          .values(params.obligationsToInsert)
          .onConflictDoNothing({ target: obligationsTable.id });
      }
      for (const ob of params.obligationsToUpdate) {
        await tx
          .update(obligationsTable)
          .set({
            title: ob.title,
            provider: ob.provider,
            category: ob.category,
            kind: ob.kind,
            installmentAmount: ob.installmentAmount,
            totalAmount: ob.totalAmount,
            remainingAmount: ob.remainingAmount,
            totalInstallments: ob.totalInstallments,
            paidInstallments: ob.paidInstallments,
            interestRateMonthly: ob.interestRateMonthly,
            nextDueDate: ob.nextDueDate,
            alertDaysBefore: ob.alertDaysBefore,
            status: ob.status,
            notes: ob.notes,
            updatedAt: ob.updatedAt,
          })
          .where(and(eq(obligationsTable.id, ob.id), eq(obligationsTable.ownerId, params.ownerId)));
      }
      if (params.paymentsToInsert.length > 0) {
        await tx
          .insert(paymentsTable)
          .values(params.paymentsToInsert)
          .onConflictDoNothing({ target: paymentsTable.id });
      }
      if (params.vehiclesToInsert.length > 0) {
        await tx
          .insert(vehiclesTable)
          .values(params.vehiclesToInsert)
          .onConflictDoNothing({ target: vehiclesTable.id });
      }
      for (const v of params.vehiclesToUpdate) {
        await tx
          .update(vehiclesTable)
          .set({
            name: v.name,
            plate: v.plate,
            year: v.year,
            notes: v.notes,
            updatedAt: v.updatedAt,
          })
          .where(and(eq(vehiclesTable.id, v.id), eq(vehiclesTable.ownerId, params.ownerId)));
      }
      if (params.vehicleExpensesToInsert.length > 0) {
        await tx
          .insert(vehicleExpensesTable)
          .values(params.vehicleExpensesToInsert)
          .onConflictDoNothing({ target: vehicleExpensesTable.id });
      }
      for (const ve of params.vehicleExpensesToUpdate) {
        await tx
          .update(vehicleExpensesTable)
          .set({
            vehicleId: ve.vehicleId,
            category: ve.category,
            title: ve.title,
            provider: ve.provider,
            amount: ve.amount,
            date: ve.date,
            dueDate: ve.dueDate,
            isPaid: ve.isPaid,
            odometerKm: ve.odometerKm,
            downPayment: ve.downPayment,
            totalInstallments: ve.totalInstallments,
            paidInstallments: ve.paidInstallments,
            notes: ve.notes,
            updatedAt: ve.updatedAt,
          })
          .where(
            and(
              eq(vehicleExpensesTable.id, ve.id),
              eq(vehicleExpensesTable.ownerId, params.ownerId),
            ),
          );
      }
      if (params.settingsToSave) {
        await tx
          .insert(userSettingsTable)
          .values(params.settingsToSave)
          .onConflictDoUpdate({
            target: userSettingsTable.ownerId,
            set: {
              monthlyBudget: params.settingsToSave.monthlyBudget,
              payoffStrategy: params.settingsToSave.payoffStrategy,
              defaultAlertDays: params.settingsToSave.defaultAlertDays,
              currency: params.settingsToSave.currency,
              updatedAt: params.settingsToSave.updatedAt,
            },
          });
      }
    });
  } catch (error) {
    wrapDbError('applyWorkspaceRestoreTx', error);
  }
}
