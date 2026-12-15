import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  // Already running as an installed standalone app (no browser bar)
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap'
      : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClasses}>
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{isInstallable ? 'Instalar Aplicação' : 'Instalar no Telemóvel'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h3 id="pwa-install-title" className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Instalar como Aplicativo (Sem Browser)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                Instale o aplicativo no seu telemóvel ou computador para abrir diretamente a partir do
                ecrã inicial em ecrã inteiro, sem barras de endereço do navegador.
              </p>

              {isInIframe && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
                  Está a ver a aplicação dentro da moldura de pré-visualização. Para o telemóvel ou
                  computador instalar como aplicativo nativo (e não apenas criar um atalho), abra o{' '}
                  <strong>link partilhado direto</strong> numa aba própria do Chrome ou Safari e toque em{' '}
                  <strong>Instalar aplicação</strong>.
                </div>
              )}

              {isIOS ? (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    No iPhone / iPad (Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Abra o endereço da aplicação diretamente no Safari (fora de pré-visualizações).
                    </li>
                    <li className="flex items-center gap-1.5 flex-wrap">
                      <span>2. Toque no botão</span>
                      <Share className="w-3.5 h-3.5 inline text-teal-700 dark:text-teal-400" />
                      <strong>Partilhar</strong>
                      <span>na barra inferior do Safari.</span>
                    </li>
                    <li>
                      Desça e toque em <strong>Adicionar ao Ecrã Principal</strong> e confirme.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      No Android (Chrome / Edge):
                    </p>
                    <p>
                      Abra o endereço da aplicação numa aba direta do Chrome, toque no menu{' '}
                      <MoreVertical className="w-3.5 h-3.5 inline text-slate-500" /> e selecione{' '}
                      <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã inicial</strong>.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      No Computador (Chrome / Edge):
                    </p>
                    <p>
                      Clique no ícone de instalação na barra de endereços ou em{' '}
                      <strong>Menu → Instalar</strong> para abrir numa janela própria sem separadores.
                    </p>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
