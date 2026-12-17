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

const STATIC_HOST_ERROR_MSG =
  'Este endereço não tem o servidor da base de dados ativo. Para gravar e sincronizar entre telemóvel e computador, abra o aplicativo pelo endereço oficial do servidor publicado.';

const SERVER_UNREACHABLE_ERROR_MSG =
  'Não foi possível comunicar com o servidor da base de dados. Verifique a ligação à internet e tente novamente.';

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
  const method = (options.method || 'GET').toUpperCase();
  const isSafeRetryMethod = method === 'GET' || method === 'HEAD';
  const maxAttempts = isSafeRetryMethod ? 3 : 2;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let res: Response;
    try {
      res = await fetch(url, {
        cache: 'no-store',
        credentials: 'same-origin',
        ...options,
        headers,
      });
    } catch {
      if (attempt < maxAttempts - 1) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      throw new Error(SERVER_UNREACHABLE_ERROR_MSG);
    }

    const isTransientGateway = res.status === 502 || res.status === 503 || res.status === 504;
    if ((isTransientGateway || (isSafeRetryMethod && res.status === 500)) && attempt < maxAttempts - 1) {
      await sleep(800 * (attempt + 1));
      continue;
    }

    const jsonContent = isJsonResponse(res);
    const data = jsonContent
      ? ((await res.json().catch(() => null)) as ({ error?: string } & T) | null)
      : null;

    if (!jsonContent || data === null) {
      if (res.status === 404 || res.status === 405) {
        throw new Error(STATIC_HOST_ERROR_MSG);
      }
      throw new Error(SERVER_UNREACHABLE_ERROR_MSG);
    }

    if (!res.ok) {
      throw new Error(data.error || `Erro ao comunicar com o servidor (${res.status}).`);
    }

    return data;
  }

  throw new Error(SERVER_UNREACHABLE_ERROR_MSG);
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const retryDelaysMs = [600, 1200, 2000, 3000];

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      const res = await fetch('/api/auth/status', {
        cache: 'no-store',
        credentials: 'same-origin',
      });

      const isTransient =
        res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;
      if (isTransient && attempt < retryDelaysMs.length) {
        await sleep(retryDelaysMs[attempt]);
        continue;
      }

      if (!isJsonResponse(res)) {
        if (attempt < 2) {
          await sleep(retryDelaysMs[attempt]);
          continue;
        }
        throw new Error(STATIC_HOST_ERROR_MSG);
      }

      const data = (await res.json().catch(() => null)) as
        | (AuthStatusResponse & { error?: string })
        | null;

      if (!res.ok || !data || typeof data.needsAdminSetup !== 'boolean') {
        throw new Error(data?.error || SERVER_UNREACHABLE_ERROR_MSG);
      }

      return data;
    } catch (error) {
      if (error instanceof Error && error.message === STATIC_HOST_ERROR_MSG) {
        throw error;
      }
      if (attempt < retryDelaysMs.length) {
        await sleep(retryDelaysMs[attempt]);
        continue;
      }
      throw new Error(
        error instanceof Error && error.message
          ? error.message
          : SERVER_UNREACHABLE_ERROR_MSG,
      );
    }
  }

  throw new Error(SERVER_UNREACHABLE_ERROR_MSG);
}

export async function bootstrapInitialAdmin(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/bootstrap-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginWithCredentials(payload: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchWorkspace(token: string): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>('/api/workspace', { method: 'GET' }, token);
}

export async function restoreWorkspaceApi(
  token: string,
  payload: WorkspaceRestorePayload,
): Promise<WorkspaceRestoreResponse> {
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
  return apiRequest<{ obligation: Obligation }>(
    `/api/obligations/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(draft) },
    token,
  );
}

export async function deleteObligationApi(token: string, id: string): Promise<{ ok: boolean }> {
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
  return apiRequest<{ obligation: Obligation; payment: PaymentRecord }>(
    `/api/obligations/${encodeURIComponent(id)}/pay`,
    { method: 'POST', body: JSON.stringify(options) },
    token,
  );
}

export async function seedSamplesApi(token: string): Promise<{ obligations: Obligation[] }> {
  return apiRequest<{ obligations: Obligation[] }>(
    '/api/obligations/seed-samples',
    { method: 'POST' },
    token,
  );
}

export async function deletePaymentApi(token: string, id: string): Promise<{ ok: boolean }> {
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
  return apiRequest<{ vehicle: Vehicle }>(
    `/api/vehicles/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(draft) },
    token,
  );
}

export async function deleteVehicleApi(token: string, id: string): Promise<{ ok: boolean }> {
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
  return apiRequest<{ expense: VehicleExpense }>(
    `/api/vehicle-expenses/${encodeURIComponent(id)}/pay-installment`,
    { method: 'POST', body: JSON.stringify(options) },
    token,
  );
}

export async function deleteVehicleExpenseApi(token: string, id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/vehicle-expenses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

// --- ADMIN API ---
export async function fetchAdminUsersApi(token: string): Promise<{ users: AuthUser[] }> {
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
  return apiRequest<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function deleteAdminUserApi(token: string, id: string): Promise<{ ok: boolean }> {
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
  return apiRequest<{ appConfig: AppConfig }>(
    '/api/admin/config',
    { method: 'PUT', body: JSON.stringify(config) },
    token,
  );
}
