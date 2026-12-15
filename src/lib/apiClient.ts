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

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    if (res.status === 404 && !data.error) {
      throw new Error(
        'Serviço de autenticação indisponível (404). Recarregue a página ou abra a aplicação a partir do ambiente principal.',
      );
    }
    throw new Error(data.error || `Erro na comunicação (${res.status}).`);
  }
  return data;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/auth/status');
}

export function bootstrapInitialAdmin(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/bootstrap-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithCredentials(payload: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchWorkspace(token: string): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>('/api/workspace', { method: 'GET' }, token);
}

export function changeOwnPassword(
  token: string,
  payload: { currentPassword: string; newPassword: string },
): Promise<{ token: string; user: AuthUser }> {
  return apiRequest<{ token: string; user: AuthUser }>(
    '/api/auth/password',
    { method: 'PUT', body: JSON.stringify(payload) },
    token,
  );
}

export function saveUserPlanSettings(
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

export function createObligationApi(
  token: string,
  draft: ObligationDraftInput,
): Promise<{ obligation: Obligation }> {
  return apiRequest<{ obligation: Obligation }>(
    '/api/obligations',
    { method: 'POST', body: JSON.stringify(draft) },
    token,
  );
}

export function updateObligationApi(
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

export function deleteObligationApi(token: string, id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/obligations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export function payObligationApi(
  token: string,
  id: string,
  options: { amount: number; paidDate: string; note: string; advanceDueDate: boolean },
): Promise<{ obligation: Obligation; payment: PaymentRecord }> {
  return apiRequest<{ obligation: Obligation; payment: PaymentRecord }>(
    `/api/obligations/${encodeURIComponent(id)}/pay`,
    { method: 'POST', body: JSON.stringify(options) },
    token,
  );
}

export function seedSamplesApi(token: string): Promise<{ obligations: Obligation[] }> {
  return apiRequest<{ obligations: Obligation[] }>(
    '/api/obligations/seed-samples',
    { method: 'POST' },
    token,
  );
}

export function deletePaymentApi(token: string, id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/payments/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

// --- ADMIN API ---
export function fetchAdminUsersApi(token: string): Promise<{ users: AuthUser[] }> {
  return apiRequest<{ users: AuthUser[] }>('/api/admin/users', { method: 'GET' }, token);
}

export function createAdminUserApi(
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

export function updateAdminUserApi(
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

export function deleteAdminUserApi(token: string, id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export function updateAdminCredentialsApi(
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

export function updateAppConfigApi(
  token: string,
  config: AppConfig,
): Promise<{ appConfig: AppConfig }> {
  return apiRequest<{ appConfig: AppConfig }>(
    '/api/admin/config',
    { method: 'PUT', body: JSON.stringify(config) },
    token,
  );
}
