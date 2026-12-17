import {
  Building2,
  Check,
  KeyRound,
  Save,
  Shield,
  Sliders,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  STRATEGY_META,
  type AppConfig,
  type AuthUser,
  type CurrencyCode,
  type EnvironmentTheme,
  type ObligationCategory,
  type PayoffStrategy,
  type UserRole,
} from '../types/finance';

interface AdminPanelViewProps {
  currentUser: AuthUser;
  appConfig: AppConfig;
  users: AuthUser[];
  onSaveAppConfig: (config: AppConfig) => Promise<void>;
  onCreateUser: (input: {
    username: string;
    displayName: string;
    password: string;
    role: UserRole;
    isActive: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    userId: string,
    payload: {
      username?: string;
      displayName?: string;
      password?: string;
      role?: UserRole;
      isActive?: boolean;
    },
  ) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  onUpdateAdminCredentials: (payload: {
    currentPassword: string;
    newUsername: string;
    newPassword?: string;
    displayName?: string;
  }) => Promise<void>;
}

const inputBaseClass =
  'w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500';

export function AdminPanelView({
  currentUser,
  appConfig,
  users,
  onSaveAppConfig,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onUpdateAdminCredentials,
}: AdminPanelViewProps) {
  const [subTab, setSubTab] = useState<'users' | 'credentials' | 'config'>('users');

  // Create user form state
  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('user');
  const [newActive, setNewActive] = useState(true);
  const [userSaving, setUserSaving] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  // Reset password for a specific user
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Admin self-credentials redefine state
  const [adminUsername, setAdminUsername] = useState(currentUser.username);
  const [adminDisplayName, setAdminDisplayName] = useState(currentUser.displayName);
  const [adminCurrentPassword, setAdminCurrentPassword] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [credSaving, setCredSaving] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credSuccess, setCredSuccess] = useState<string | null>(null);

  // AppConfig form state
  const [appName, setAppName] = useState(appConfig.appName);
  const [appSubtitle, setAppSubtitle] = useState(appConfig.appSubtitle);
  const [environmentTheme, setEnvironmentTheme] = useState<EnvironmentTheme>(
    appConfig.environmentTheme,
  );
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(appConfig.defaultCurrency);
  const [defaultAlertDays, setDefaultAlertDays] = useState(String(appConfig.defaultAlertDays));
  const [defaultPayoffStrategy, setDefaultPayoffStrategy] = useState<PayoffStrategy>(
    appConfig.defaultPayoffStrategy,
  );
  const [defaultMonthlyBudget, setDefaultMonthlyBudget] = useState(
    String(appConfig.defaultMonthlyBudget),
  );
  const [allowSampleDataButton, setAllowSampleDataButton] = useState(
    appConfig.allowSampleDataButton,
  );
  const [enabledCategories, setEnabledCategories] = useState<ObligationCategory[]>(
    appConfig.enabledCategories,
  );
  const [maintenanceNotice, setMaintenanceNotice] = useState(appConfig.maintenanceNotice);
  const [configSaving, setConfigSaving] = useState(false);
  const [configSaved, setConfigSaved] = useState(false);

  useEffect(() => {
    setAdminUsername(currentUser.username);
    setAdminDisplayName(currentUser.displayName);
  }, [currentUser.username, currentUser.displayName]);

  useEffect(() => {
    setAppName(appConfig.appName);
    setAppSubtitle(appConfig.appSubtitle);
    setEnvironmentTheme(appConfig.environmentTheme);
    setDefaultCurrency(appConfig.defaultCurrency);
    setDefaultAlertDays(String(appConfig.defaultAlertDays));
    setDefaultPayoffStrategy(appConfig.defaultPayoffStrategy);
    setDefaultMonthlyBudget(String(appConfig.defaultMonthlyBudget));
    setAllowSampleDataButton(appConfig.allowSampleDataButton);
    setEnabledCategories(appConfig.enabledCategories);
    setMaintenanceNotice(appConfig.maintenanceNotice);
  }, [appConfig]);

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    setUserError(null);
    setUserSuccess(null);

    const cleanUsername = newUsername.trim();
    if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(cleanUsername)) {
      setUserError('O nome de utilizador deve ter 2 a 40 caracteres (letras, números, _ . -).');
      return;
    }
    if (newPassword.length < 4) {
      setUserError('A palavra-passe inicial deve ter pelo menos 4 caracteres.');
      return;
    }

    setUserSaving(true);
    try {
      await onCreateUser({
        username: cleanUsername,
        displayName: newName.trim() || cleanUsername,
        password: newPassword,
        role: newRole,
        isActive: newActive,
      });
      setNewUsername('');
      setNewName('');
      setNewPassword('');
      setNewRole('user');
      setNewActive(true);
      setUserSuccess(`Conta "${cleanUsername}" criada com sucesso.`);
      setTimeout(() => setUserSuccess(null), 3500);
    } catch (error) {
      setUserError(error instanceof Error ? error.message : 'Erro ao criar conta.');
    } finally {
      setUserSaving(false);
    }
  };

  const handleToggleRole = async (account: AuthUser) => {
    setUserError(null);
    setBusyAccountId(account.id);
    try {
      await onUpdateUser(account.id, {
        role: account.role === 'admin' ? 'user' : 'admin',
      });
    } catch (error) {
      setUserError(error instanceof Error ? error.message : 'Não foi possível alterar o papel.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleToggleActive = async (account: AuthUser) => {
    setUserError(null);
    setBusyAccountId(account.id);
    try {
      await onUpdateUser(account.id, {
        isActive: !account.isActive,
      });
    } catch (error) {
      setUserError(error instanceof Error ? error.message : 'Não foi possível alterar o estado.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleResetUserPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setUserError(null);
    if (resetPasswordValue.length < 4) {
      setUserError('A nova palavra-passe deve ter pelo menos 4 caracteres.');
      return;
    }
    setBusyAccountId(resetTarget.id);
    try {
      await onUpdateUser(resetTarget.id, { password: resetPasswordValue });
      setUserSuccess(`Palavra-passe de "${resetTarget.username}" redefinida.`);
      setResetTarget(null);
      setResetPasswordValue('');
      setTimeout(() => setUserSuccess(null), 3500);
    } catch (error) {
      setUserError(error instanceof Error ? error.message : 'Erro ao redefinir palavra-passe.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleRemoveAccount = async (account: AuthUser) => {
    setUserError(null);
    setBusyAccountId(account.id);
    try {
      await onDeleteUser(account.id);
    } catch (error) {
      setUserError(error instanceof Error ? error.message : 'Erro ao remover conta.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleSaveAdminCredentials = async (e: FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredSuccess(null);

    if (!adminCurrentPassword) {
      setCredError('Introduza a palavra-passe atual para confirmar a alteração.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(adminUsername.trim())) {
      setCredError('O nome de utilizador deve ter 2 a 40 caracteres (letras, números, _ . -).');
      return;
    }
    if (adminNewPassword && adminNewPassword.length < 4) {
      setCredError('A nova palavra-passe deve ter pelo menos 4 caracteres.');
      return;
    }
    if (adminNewPassword !== adminConfirmPassword) {
      setCredError('A confirmação da nova palavra-passe não coincide.');
      return;
    }

    setCredSaving(true);
    try {
      await onUpdateAdminCredentials({
        currentPassword: adminCurrentPassword,
        newUsername: adminUsername.trim(),
        newPassword: adminNewPassword || undefined,
        displayName: adminDisplayName.trim() || adminUsername.trim(),
      });
      setAdminCurrentPassword('');
      setAdminNewPassword('');
      setAdminConfirmPassword('');
      setCredSuccess('Credenciais de administrador atualizadas com sucesso.');
      setTimeout(() => setCredSuccess(null), 3500);
    } catch (error) {
      setCredError(error instanceof Error ? error.message : 'Erro ao atualizar credenciais.');
    } finally {
      setCredSaving(false);
    }
  };

  const handleToggleCategory = (cat: ObligationCategory) => {
    setEnabledCategories((prev) => {
      if (prev.includes(cat)) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setConfigSaving(true);
    setConfigSaved(false);
    try {
      await onSaveAppConfig({
        appName: appName.trim() || 'Gestão Pessoal',
        appSubtitle: appSubtitle.trim(),
        environmentTheme,
        defaultCurrency,
        defaultAlertDays: Math.max(0, parseInt(defaultAlertDays, 10) || 0),
        defaultPayoffStrategy,
        defaultMonthlyBudget: Math.max(0, parseFloat(defaultMonthlyBudget) || 0),
        allowSampleDataButton,
        enabledCategories,
        maintenanceNotice: maintenanceNotice.trim(),
      });
      setConfigSaved(true);
      setTimeout(() => setConfigSaved(false), 3000);
    } finally {
      setConfigSaving(false);
    }
  };

  const adminCount = users.filter((u) => u.role === 'admin').length;
  const activeCount = users.filter((u) => u.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Administração do Aplicativo
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Crie contas de utilizadores e administradores, redefina credenciais e configure todo o sistema
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'users'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Utilizadores e Admins ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('credentials')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'credentials'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Redefinir Dados Admin
          </button>
          <button
            type="button"
            onClick={() => setSubTab('config')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'config'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Configurar Aplicativo
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total de Contas</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {users.length}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            {activeCount} contas ativas
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Administradores</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {adminCount}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            Controlo total de definições e contas
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Sessão Atual</span>
          <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1.5 truncate">
            {currentUser.username}
          </p>
          <span className="text-[11px] text-teal-700 dark:text-teal-400 font-medium mt-1 block">
            Administrador autenticado
          </span>
        </div>
      </div>

      {subTab === 'users' && (
        <div className="space-y-6">
          {/* Create User / Admin Form */}
          <form
            onSubmit={handleAddUser}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Criar Novo Utilizador ou Administrador
              </h3>
            </div>

            {userError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
              >
                {userError}
              </div>
            )}
            {userSuccess && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300"
              >
                {userSuccess}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome de Utilizador (Login) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="ex.: maria.silva"
                  className={inputBaseClass}
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome Completo
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Maria Silva"
                  className={inputBaseClass}
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Palavra-passe *
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mín. 4 caracteres"
                  className={inputBaseClass}
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Perfil
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className={inputBaseClass}
                >
                  <option value="user">Utilizador</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>

              <div className="md:col-span-2 flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={newActive}
                    onChange={(e) => setNewActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-700"
                  />
                  Ativo
                </label>
                <button
                  type="submit"
                  disabled={userSaving}
                  className="flex-1 px-3.5 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {userSaving ? 'A criar...' : 'Criar Conta'}
                </button>
              </div>
            </div>
          </form>

          {/* Reset Password Inline Box */}
          {resetTarget && (
            <form
              onSubmit={handleResetUserPassword}
              className="bg-white dark:bg-[#111827] border border-teal-700 dark:border-teal-500 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4"
            >
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nova palavra-passe para {resetTarget.displayName} ({resetTarget.username})
                </label>
                <input
                  type="password"
                  required
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  placeholder="Introduza a nova palavra-passe"
                  className={inputBaseClass}
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResetTarget(null);
                    setResetPasswordValue('');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyAccountId === resetTarget.id}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg cursor-pointer"
                >
                  Guardar Nova Senha
                </button>
              </div>
            </form>
          )}

          {/* Accounts Directory Table */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Contas Criadas no Aplicativo
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Utilize o nome de utilizador e a palavra-passe na tela de login para entrar com qualquer conta abaixo
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Utilizador</th>
                    <th className="py-2.5 px-4">Login</th>
                    <th className="py-2.5 px-4">Perfil</th>
                    <th className="py-2.5 px-4">Estado</th>
                    <th className="py-2.5 px-5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {users.map((account) => {
                    const isSelf = account.id === currentUser.id;
                    const busy = busyAccountId === account.id;

                    return (
                      <tr
                        key={account.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition-colors"
                      >
                        <td className="py-3.5 px-5 font-semibold text-slate-900 dark:text-slate-100">
                          {account.displayName}
                          {isSelf && (
                            <span className="ml-2 text-xs font-normal text-teal-700 dark:text-teal-400">
                              (Sessão atual)
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {account.username}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium">
                          {account.role === 'admin' ? (
                            <span className="inline-flex items-center gap-1.5 text-teal-800 dark:text-teal-400 font-semibold">
                              <Shield className="w-3.5 h-3.5" />
                              Administrador
                            </span>
                          ) : (
                            <span className="text-slate-700 dark:text-slate-300">Utilizador</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium">
                          {account.isActive ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <UserCheck className="w-3.5 h-3.5" />
                              Ativo
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                              <UserX className="w-3.5 h-3.5" />
                              Desativado
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setResetTarget(account);
                                setResetPasswordValue('');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Redefinir Senha
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleRole(account)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  {account.role === 'admin' ? 'Tornar Utilizador' : 'Tornar Admin'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleActive(account)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  {account.isActive ? 'Desativar' : 'Ativar'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRemoveAccount(account)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors cursor-pointer"
                                  aria-label={`Remover ${account.username}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'credentials' && (
        <form
          onSubmit={handleSaveAdminCredentials}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-2xl space-y-5"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Redefinir Dados do Administrador
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Altere o nome de login (ex.: de Admin para o seu nome) e a palavra-passe da conta atual
            </p>
          </div>

          {credError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
            >
              {credError}
            </div>
          )}
          {credSuccess && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300"
            >
              {credSuccess}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nome de Utilizador (Login) *
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                className={inputBaseClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nome de Apresentação
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                value={adminDisplayName}
                onChange={(e) => setAdminDisplayName(e.target.value)}
                className={inputBaseClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Palavra-passe Atual *
            </label>
            <input
              type="password"
              required
              value={adminCurrentPassword}
              onChange={(e) => setAdminCurrentPassword(e.target.value)}
              placeholder="Confirme a sua palavra-passe atual"
              className={inputBaseClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nova Palavra-passe (opcional)
              </label>
              <input
                type="password"
                value={adminNewPassword}
                onChange={(e) => setAdminNewPassword(e.target.value)}
                placeholder="Deixe vazio para manter"
                className={inputBaseClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirmar Nova Palavra-passe
              </label>
              <input
                type="password"
                value={adminConfirmPassword}
                onChange={(e) => setAdminConfirmPassword(e.target.value)}
                placeholder="Repita a nova palavra-passe"
                className={inputBaseClass}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <button
              type="submit"
              disabled={credSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {credSaving ? 'A atualizar...' : 'Guardar Novos Dados do Admin'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'config' && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Configurações Globais do Aplicativo
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure ambiente padrão, identidade, categorias ativas, moeda, alertas e orçamento inicial
              </p>
            </div>
            <button
              type="submit"
              disabled={configSaving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {configSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {configSaving
                ? 'A guardar...'
                : configSaved
                  ? 'Configurações Guardadas'
                  : 'Guardar Configurações'}
            </button>
          </div>

          {/* Environment Theme Selector */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Ambiente Padrão do Aplicativo
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setEnvironmentTheme('executive')}
                className={`text-left p-4 rounded-lg border transition-colors cursor-pointer flex items-start gap-3 ${
                  environmentTheme === 'executive'
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-50/40 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-slate-900 text-teal-400 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Ambiente Profissional (Executivo)
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Superfície escura corporativa de alto contraste, ideal para análise financeira contínua e gráficos executivos.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setEnvironmentTheme('classic')}
                className={`text-left p-4 rounded-lg border transition-colors cursor-pointer flex items-start gap-3 ${
                  environmentTheme === 'classic'
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-50/40 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                  <Sun className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Ambiente Clássico (Claro)
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Estética clara e editorial tradicional para consulta diurna de prestações e faturas.
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nome do Aplicativo
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.APP_NAME_MAX}
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className={inputBaseClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Subtítulo da Tela de Login
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.APP_SUBTITLE_MAX}
                value={appSubtitle}
                onChange={(e) => setAppSubtitle(e.target.value)}
                className={inputBaseClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Aviso Global no Painel (opcional — visível após iniciar sessão)
            </label>
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.NOTICE_MAX}
              value={maintenanceNotice}
              onChange={(e) => setMaintenanceNotice(e.target.value)}
              placeholder="Ex.: Lembrete: fecho mensal de faturas no dia 25."
              className={inputBaseClass}
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start gap-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/60 max-w-xl">
              <input
                type="checkbox"
                checked={allowSampleDataButton}
                onChange={(e) => setAllowSampleDataButton(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 text-teal-700"
              />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">
                  Exibir Botão de Exemplos Iniciais
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 block mt-0.5">
                  Permite carregar cartões, ginásio e telecomunicações de demonstração em contas vazias.
                </span>
              </div>
            </label>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
              Categorias Ativas no Aplicativo
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {(Object.keys(CATEGORY_META) as ObligationCategory[]).map((cat) => {
                const checked = enabledCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      checked
                        ? 'border-teal-700 dark:border-teal-500 bg-teal-50/50 dark:bg-teal-950/30 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleCategory(cat)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-700"
                    />
                    <span>{CATEGORY_META[cat].shortLabel}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Moeda Padrão
              </label>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                className={inputBaseClass}
              >
                <option value="EUR">Euro (€ EUR)</option>
                <option value="BRL">Real (R$ BRL)</option>
                <option value="USD">Dólar ($ USD)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Orçamento Mensal Inicial
              </label>
              <input
                type="number"
                min="0"
                step="10"
                value={defaultMonthlyBudget}
                onChange={(e) => setDefaultMonthlyBudget(e.target.value)}
                className={`${inputBaseClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Alerta Padrão (dias)
              </label>
              <input
                type="number"
                min="0"
                max={BLUEPRINT_LIMITS.MAX_ALERT_DAYS}
                value={defaultAlertDays}
                onChange={(e) => setDefaultAlertDays(e.target.value)}
                className={`${inputBaseClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Estratégia Padrão
              </label>
              <select
                value={defaultPayoffStrategy}
                onChange={(e) => setDefaultPayoffStrategy(e.target.value as PayoffStrategy)}
                className={inputBaseClass}
              >
                {(Object.keys(STRATEGY_META) as PayoffStrategy[]).map((sKey) => (
                  <option key={sKey} value={sKey}>
                    {STRATEGY_META[sKey].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
