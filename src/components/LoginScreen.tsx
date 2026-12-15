import {
  BellRing,
  Building2,
  CalendarClock,
  CreditCard,
  Dumbbell,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Smartphone,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  bootstrapInitialAdmin,
  loginWithCredentials,
  type AuthSessionResponse,
} from '../lib/apiClient';
import type { EnvironmentTheme } from '../types/finance';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  appName: string;
  appSubtitle: string;
  environmentTheme: EnvironmentTheme;
  onChangeEnvironment: (env: EnvironmentTheme) => void;
  needsAdminSetup: boolean;
  statusLoading: boolean;
  statusError: string | null;
  onRetryStatus: () => void;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function LoginScreen({
  appName,
  appSubtitle,
  environmentTheme,
  onChangeEnvironment,
  needsAdminSetup,
  statusLoading,
  statusError,
  onRetryStatus,
  onAuthenticated,
}: LoginScreenProps) {
  const [username, setUsername] = useState(needsAdminSetup ? 'Admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (needsAdminSetup && !username) {
      setUsername('Admin');
    }
  }, [needsAdminSetup, username]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const session = await loginWithCredentials({
        username: username.trim(),
        password,
      });
      onAuthenticated(session);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Falha ao iniciar sessão.');
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 4) {
      setErrorMsg('A palavra-passe deve ter pelo menos 4 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('As palavras-passe não coincidem.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await bootstrapInitialAdmin({
        username: username.trim() || 'Admin',
        password,
        displayName: 'Administrador',
      });
      onAuthenticated(session);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Falha ao ativar administrador.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b101b] flex flex-col justify-between transition-colors">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <svg
              viewBox="0 0 28 28"
              className="w-7 h-7 text-teal-700 dark:text-teal-500 shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="24" height="24" rx="6" fill="currentColor" />
              <path
                d="M8.5 14.5L12 18L19.5 10"
                stroke="#ffffff"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-slate-100">
              {appName}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center py-12 px-6">
        <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold text-teal-700 dark:text-teal-400 tracking-wide uppercase">
              {appSubtitle}
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-[1.12] max-w-xl">
              Controle todas as suas prestações e dívidas num só plano claro.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg">
              Entre com a conta criada pelo administrador para aceder às suas prestações,
              dívidas de cartões, ginásio, telecomunicações, alertas de vencimento e plano de
              pagamentos.
            </p>

            {/* Login or Initial Admin Activation Card */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-md space-y-4">
              {statusLoading ? (
                <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  A preparar ecrã de acesso...
                </div>
              ) : statusError ? (
                <div className="space-y-3">
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {statusError}
                  </div>
                  <button
                    type="button"
                    onClick={onRetryStatus}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Tentar Ligação Novamente
                  </button>
                </div>
              ) : needsAdminSetup ? (
                <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>Primeiro Acesso — Configurar Administrador</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Defina a palavra-passe inicial para a conta <strong>Admin</strong> (por exemplo,{' '}
                    <span className="font-mono">123456</span>). Poderá redefinir o nome e a
                    palavra-passe dentro do painel de Administração.
                  </p>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nome do Administrador
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Admin"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Palavra-passe Inicial
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Ex.: 123456"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        aria-label="Mostrar ou ocultar palavra-passe"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Confirmar Palavra-passe
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a palavra-passe"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <UserCheck className="w-4 h-4" />
                    {submitting ? 'A ativar...' : 'Ativar Administrador e Entrar'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>Iniciar Sessão</span>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Utilizador
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Admin ou nome de utilizador"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Palavra-passe
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Introduza a palavra-passe"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        aria-label="Mostrar ou ocultar palavra-passe"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4" />
                    {submitting ? 'A verificar...' : 'Entrar no Aplicativo'}
                  </button>
                </form>
              )}
            </div>
          </div>

          <div
            id="recursos"
            className="lg:col-span-6 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800"
          >
            <div className="p-5 flex items-start gap-4">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Prestações e Dívidas de Cartões
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Acompanhe parcelas pagas, saldo devedor restante, juros mensais e amortizações extra.
                </p>
              </div>
            </div>

            <div className="p-5 flex items-start gap-4">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Alertas de Vencimento Configuráveis
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Sinalização imediata para pagamentos atrasados, com vencimento hoje ou nos próximos dias.
                </p>
              </div>
            </div>

            <div className="p-5 flex items-start gap-4">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Plano de Pagamentos Inteligente
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Simule estratégias Avalanche, Bola de Neve ou por vencimento e veja a data exata de quitação.
                </p>
              </div>
            </div>

            <div className="p-5 flex items-start gap-4">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                <div className="flex items-center gap-0.5">
                  <Dumbbell className="w-3.5 h-3.5" />
                  <Smartphone className="w-3.5 h-3.5" />
                </div>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ginásio, Telecomunicações e Outros
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Mensalidades recorrentes, pacotes de fibra, seguros e gestão centralizada pelo administrador.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] py-4 px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>{appName} · Controlo de Prestações e Plano de Pagamentos</span>

          <div className="flex items-center gap-3 flex-wrap">
            <PWAInstallButton variant="compact" />
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeEnvironment('executive')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  environmentTheme === 'executive'
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Building2 className="w-3 h-3" />
                Profissional
              </button>
              <button
                type="button"
                onClick={() => onChangeEnvironment('classic')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  environmentTheme === 'classic'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Sun className="w-3 h-3" />
                Clássico
              </button>
            </div>
          </div>
        </div>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
