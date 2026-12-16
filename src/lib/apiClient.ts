import type {
  AppConfig,
  AuthUser,
  CurrencyCode,
  Obligation,
  ObligationCategory,
  ObligationKind,
  ObligationStatus,
  PaymentRecord,
  PayoffStrategy,
  UserPlanSettings,
  UserRole,
  Vehicle,
  VehicleExpense,
  VehicleExpenseCategory,
} from '../types/finance';

import { localFallbackStore } from './localFallbackStore';

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  appName: string;
  appSubtitle: string;
  environmentTheme: 'classic' | 'executive';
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

type BackendMode = 'unknown' | 'server' | 'local';
let backendMode: BackendMode = 'unknown';

class StaticBackendUnavailableError extends Error {
  constructor() {
    super('STATIC_BACKEND_UNAVAILABLE');
  }
}

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store', ...options, headers });
  } catch {
    throw new StaticBackendUnavailableError();
  }

  const jsonContent = isJsonResponse(res);
  const data = jsonContent
    ? ((await res.json().catch(() => null)) as ({ error?: string } & T) | null)
    : null;

  // Non-JSON 404 or HTML fallback means static hosting (no Express server at this origin)
  if (res.status === 404 && !data?.error) {
    throw new StaticBackendUnavailableError();
  }
  if (!jsonContent || data === null) {
    throw new StaticBackendUnavailableError();
  }

  if (!res.ok) {
    throw new Error(data.error || `Erro na comunicação (${res.status}).`);
  }
  return data;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  backendMode = 'unknown';

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 2) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      if (!isJsonResponse(res)) {
        backendMode = 'local';
        return localFallbackStore.getAuthStatus();
      }
      const data = (await res.json().catch(() => null)) as
        | (AuthStatusResponse & { error?: string })
        | null;
      if (!res.ok || !data || typeof data.needsAdminSetup !== 'boolean') {
        backendMode = 'local';
        return localFallbackStore.getAuthStatus();
      }
      backendMode = 'server';
      return data;
    } catch {
      if (attempt < 2) {
        await sleep(300 * (attempt + 1));
        continue;
      }
      backendMode = 'local';
      return localFallbackStore.getAuthStatus();
    }
  }

  backendMode = 'local';
  return localFallbackStore.getAuthStatus();
}

export async function bootstrapInitialAdmin(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AuthSessionResponse> {
  if (backendMode === 'local') {
    return localFallbackStore.bootstrapAdmin(payload);
  }
  try {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    backendMode = 'server';
    return res;
  } catch (err) {
    if (err instanceof StaticBackendUnavailableError) {
      backendMode = 'local';
      return localFallbackStore.bootstrapAdmin(payload);
    }
    throw err;
  }
}

export async function loginWithCredentials(payload: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  if (backendMode === 'local') {
    return localFallbackStore.login(payload);
  }
  try {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    backendMode = 'server';
    return res;
  } catch (err) {
    if (err instanceof StaticBackendUnavailableError) {
      backendMode = 'local';
      return localFallbackStore.login(payload);
    }
    throw err;
  }
}

export async function fetchWorkspace(token: string): Promise<WorkspaceResponse> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.getWorkspace(token);
  }
  return apiRequest<WorkspaceResponse>('/api/workspace', { method: 'GET' }, token);
}

export async function restoreWorkspaceApi(
  token: string,
  payload: WorkspaceRestorePayload,
): Promise<WorkspaceRestoreResponse> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.restoreWorkspace(token, payload);
  }
  return apiRequest<WorkspaceRestoreResponse>(
    '/api/workspace/restore',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function changeOwnPassword(
  token: string,
  payload: { currentPassword: string; newPassword: string },
): Promise<{ token: string; user: AuthUser }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.changePassword(token, payload);
  }
  return apiRequest<{ token: string; user: AuthUser }>(
    '/api/auth/password',
    { method: 'PUT', body: JSON.stringify(payload) },
    token,
  );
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
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.saveSettings(token, updates);
  }
  return apiRequest<{ settings: UserPlanSettings }>(
    '/api/settings',
    { method: 'PUT', body: JSON.stringify(updates) },
    token,
  );
}

export async function createObligationApi(
  token: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.createObligation(token, draft);
  }
  return apiRequest<{ obligation: Obligation }>(
    '/api/obligations',
    { method: 'POST', body: JSON.stringify(draft) },
    token,
  );
}

export async function updateObligationApi(
  token: string,
  id: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.updateObligation(token, id, draft);
  }
  return apiRequest<{ obligation: Obligation }>(
    `/api/obligations/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(draft) },
    token,
  );
}

export async function deleteObligationApi(token: string, id: string): Promise<{ ok: boolean }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.deleteObligation(token, id);
  }
  return apiRequest<{ ok: boolean }>(
    `/api/obligations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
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
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.payObligation(token, id, options);
  }
  return apiRequest<{ obligation: Obligation; payment: PaymentRecord }>(
    `/api/obligations/${encodeURIComponent(id)}/pay`,
    { method: 'POST', body: JSON.stringify(options) },
    token,
  );
}

export async function seedSamplesApi(token: string): Promise<{ obligations: Obligation[] }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.seedSamples(token);
  }
  return apiRequest<{ obligations: Obligation[] }>(
    '/api/obligations/seed-samples',
    { method: 'POST' },
    token,
  );
}

export async function deletePaymentApi(token: string, id: string): Promise<{ ok: boolean }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.deletePayment(token, id);
  }
  return apiRequest<{ ok: boolean }>(
    `/api/payments/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

// --- VEHICLE API ---
export async function createVehicleApi(
  token: string,
  draft: VehicleDraftInput,
): Promise<{ vehicle: Vehicle }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.createVehicle(token, draft);
  }
  return apiRequest<{ vehicle: Vehicle }>(
    '/api/vehicles',
    { method: 'POST', body: JSON.stringify(draft) },
    token,
  );
}

export async function updateVehicleApi(
  token: string,
  id: string,
  draft: VehicleDraftInput,
): Promise<{ vehicle: Vehicle }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.updateVehicle(token, id, draft);
  }
  return apiRequest<{ vehicle: Vehicle }>(
    `/api/vehicles/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(draft) },
    token,
  );
}

export async function deleteVehicleApi(token: string, id: string): Promise<{ ok: boolean }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.deleteVehicle(token, id);
  }
  return apiRequest<{ ok: boolean }>(
    `/api/vehicles/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export async function createVehicleExpenseApi(
  token: string,
  draft: VehicleExpenseDraftInput,
): Promise<{ expense: VehicleExpense }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.createVehicleExpense(token, draft);
  }
  return apiRequest<{ expense: VehicleExpense }>(
    '/api/vehicle-expenses',
    { method: 'POST', body: JSON.stringify(draft) },
    token,
  );
}

export async function updateVehicleExpenseApi(
  token: string,
  id: string,
  draft: VehicleExpenseDraftInput,
): Promise<{ expense: VehicleExpense }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.updateVehicleExpense(token, id, draft);
  }
  return apiRequest<{ expense: VehicleExpense }>(
    `/api/vehicle-expenses/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(draft) },
    token,
  );
}

export async function toggleVehicleExpensePaidApi(
  token: string,
  id: string,
  isPaid?: boolean,
): Promise<{ expense: VehicleExpense }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.toggleVehicleExpensePaid(token, id, isPaid);
  }
  return apiRequest<{ expense: VehicleExpense }>(
    `/api/vehicle-expenses/${encodeURIComponent(id)}/toggle-paid`,
    { method: 'PATCH', body: JSON.stringify(typeof isPaid === 'boolean' ? { isPaid } : {}) },
    token,
  );
}

export async function payVehicleExpenseInstallmentApi(
  token: string,
  id: string,
  options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
): Promise<{ expense: VehicleExpense }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.payVehicleExpenseInstallment(token, id, options);
  }
  return apiRequest<{ expense: VehicleExpense }>(
    `/api/vehicle-expenses/${encodeURIComponent(id)}/pay-installment`,
    { method: 'POST', body: JSON.stringify(options) },
    token,
  );
}

export async function deleteVehicleExpenseApi(token: string, id: string): Promise<{ ok: boolean }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.deleteVehicleExpense(token, id);
  }
  return apiRequest<{ ok: boolean }>(
    `/api/vehicle-expenses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

// --- ADMIN API ---
export async function fetchAdminUsersApi(token: string): Promise<{ users: AuthUser[] }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.getAdminUsers(token);
  }
  return apiRequest<{ users: AuthUser[] }>('/api/admin/users', { method: 'GET' }, token);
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
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.createAdminUser(token, payload);
  }
  return apiRequest<{ user: AuthUser }>(
    '/api/admin/users',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function updateAdminUserApi(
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
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.updateAdminUser(token, id, payload);
  }
  return apiRequest<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function deleteAdminUserApi(token: string, id: string): Promise<{ ok: boolean }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.deleteAdminUser(token, id);
  }
  return apiRequest<{ ok: boolean }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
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
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.updateAdminCredentials(token, payload);
  }
  return apiRequest<{ token: string; user: AuthUser }>(
    '/api/admin/credentials',
    { method: 'PUT', body: JSON.stringify(payload) },
    token,
  );
}

export async function updateAppConfigApi(
  token: string,
  config: AppConfig,
): Promise<{ appConfig: AppConfig }> {
  if (backendMode === 'local' || token.startsWith('loc_')) {
    return localFallbackStore.updateAppConfig(token, config);
  }
  return apiRequest<{ appConfig: AppConfig }>(
    '/api/admin/config',
    { method: 'PUT', body: JSON.stringify(config) },
    token,
  );
}
