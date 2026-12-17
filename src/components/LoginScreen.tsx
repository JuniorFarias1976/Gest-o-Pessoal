import { BarChart3, ExternalLink, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import managementHeroImage from '../assets/images/personal_finance_management_hero_1797421601212.jpg';
import {
  bootstrapInitialAdmin,
  loginWithCredentials,
  type AuthSessionResponse,
} from '../lib/apiClient';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';
import { OfflineIndicator } from './OfflineIndicator';

interface LoginScreenProps {
  appName: string;
  appSubtitle: string;
  needsAdminSetup: boolean;
  statusLoading: boolean;
  statusError: string | null;
  onRetryStatus: () => void;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function LoginScreen({
  appName,
  needsAdminSetup,
  statusLoading,
  statusError,
  onRetryStatus,
  onAuthenticated,
}: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('Admin');
  const [setupDisplayName, setSetupDisplayName] = useState('Administrador');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [heroImageError, setHeroImageError] = useState(false);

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
    const cleanUsername = setupUsername.trim();
    if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(cleanUsername)) {
      setErrorMsg('O nome de utilizador deve ter 2 a 40 caracteres (letras, números, _ . -).');
      return;
    }
    if (setupPassword.length < 6) {
      setErrorMsg('A palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setErrorMsg('As palavras-passe não coincidem.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await bootstrapInitialAdmin({
        username: cleanUsername,
        displayName: setupDisplayName.trim() || 'Administrador',
        password: setupPassword,
      });
      onAuthenticated(session);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Não foi possível configurar o administrador.',
      );
      setSubmitting(false);
    }
  };

  const isAuthProviderDisabled = Boolean(
    errorMsg && errorMsg.includes('AUTH_EMAIL_PASSWORD_DISABLED'),
  );
  const providersUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`;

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

      <main className="flex-1 flex items-center py-10 px-6">
        <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Login or First-Run Setup Card */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-7 sm:p-8 flex flex-col justify-center">
            {statusLoading ? (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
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
                <div>
                  <div className="flex items-center gap-2.5 text-base font-bold text-slate-900 dark:text-slate-100">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>Configurar Conta de Administrador</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    Defina o utilizador e a palavra-passe iniciais para aceder ao aplicativo em
                    qualquer dispositivo, sem necessidade de conta Google ou email.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 space-y-2 leading-relaxed"
                  >
                    {isAuthProviderDisabled ? (
                      <>
                        <p className="font-semibold">
                          Falta ativar o login por Palavra-passe no Firebase Console (1 único passo):
                        </p>
                        <p>
                          Abra o projeto <strong>Sorteio2026</strong> ({FIREBASE_PROJECT_ID}), clique em{' '}
                          <strong>E-mail/senha</strong> e ative o botão <strong>Ativar</strong>.
                        </p>
                        <a
                          href={providersUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold underline text-red-800 dark:text-red-200"
                        >
                          Abrir Authentication no Firebase Console
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </>
                    ) : (
                      <span>{errorMsg}</span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Utilizador
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      placeholder="Admin"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nome de Exibição
                    </label>
                    <input
                      type="text"
                      required
                      value={setupDisplayName}
                      onChange={(e) => setSetupDisplayName(e.target.value)}
                      placeholder="Administrador"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Palavra-passe
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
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
                    autoComplete="new-password"
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Repita a palavra-passe"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting ? 'A criar conta...' : 'Criar Administrador e Entrar'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-5">
                <div className="flex items-center gap-2.5 text-base font-bold text-slate-900 dark:text-slate-100">
                  <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>Iniciar Sessão</span>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 space-y-2 leading-relaxed"
                  >
                    {isAuthProviderDisabled ? (
                      <>
                        <p className="font-semibold">
                          Falta ativar o login por Palavra-passe no Firebase Console (1 único passo):
                        </p>
                        <p>
                          Abra o projeto <strong>Sorteio2026</strong> ({FIREBASE_PROJECT_ID}), clique em{' '}
                          <strong>E-mail/senha</strong> e ative o botão <strong>Ativar</strong>.
                        </p>
                        <a
                          href={providersUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold underline text-red-800 dark:text-red-200"
                        >
                          Abrir Authentication no Firebase Console
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </>
                    ) : (
                      <span>{errorMsg}</span>
                    )}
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

          {/* Management Hero Image */}
          <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[280px] sm:min-h-[380px] lg:min-h-[460px]">
            {!heroImageError ? (
              <img
                src={managementHeroImage}
                alt="Espaço de trabalho de gestão financeira pessoal com gráficos e planeamento"
                referrerPolicy="no-referrer"
                onError={() => setHeroImageError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 text-slate-200 p-8">
                <BarChart3 className="w-12 h-12 text-teal-400" />
                <span className="text-sm font-semibold tracking-tight">{appName}</span>
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] py-4 px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>{appName}</span>
        </div>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
