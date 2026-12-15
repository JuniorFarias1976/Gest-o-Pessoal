import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  HardDrive,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import type { CloudUserInfo } from '../lib/cloudSync';
import type { WorkspaceRestorePayload } from '../lib/apiClient';
import { parseBackupJsonText } from '../lib/persistentMirror';

interface DataProtectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  cloudUser: CloudUserInfo | null;
  cloudSyncing: boolean;
  lastSyncedAt: string | null;
  recordSummary: {
    obligations: number;
    payments: number;
    vehicles: number;
    vehicleExpenses: number;
  };
  onConnectCloud: () => Promise<void>;
  onSyncCloudNow: () => Promise<{ pulled: number; uploaded: number }>;
  onDisconnectCloud: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (
    payload: WorkspaceRestorePayload,
  ) => Promise<{ obligations: number; payments: number; vehicles: number; vehicleExpenses: number }>;
}

export function DataProtectionModal({
  isOpen,
  onClose,
  cloudUser,
  cloudSyncing,
  lastSyncedAt,
  recordSummary,
  onConnectCloud,
  onSyncCloudNow,
  onDisconnectCloud,
  onExportBackup,
  onImportBackup,
}: DataProtectionModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  if (!isOpen) return null;

  const totalRecords =
    recordSummary.obligations +
    recordSummary.payments +
    recordSummary.vehicles +
    recordSummary.vehicleExpenses;

  const handleConnect = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      await onConnectCloud();
      setFeedback({
        type: 'success',
        text: 'Conta Google ligada e dados sincronizados na nuvem com sucesso.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Não foi possível ligar a conta Google neste momento.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await onSyncCloudNow();
      setFeedback({
        type: 'success',
        text: `Sincronização concluída (${res.pulled} restaurados da nuvem, ${res.uploaded} enviados para a nuvem).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Não foi possível sincronizar os dados com a nuvem.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      await onDisconnectCloud();
      setFeedback({
        type: 'success',
        text: 'Sincronização Google desligada. Os dados locais continuam intactos.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erro ao desligar conta Google.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setBusy(true);
    try {
      const text = await file.text();
      const payload = parseBackupJsonText(text);
      const added = await onImportBackup(payload);
      const totalAdded =
        added.obligations + added.payments + added.vehicles + added.vehicleExpenses;
      setFeedback({
        type: 'success',
        text:
          totalAdded > 0
            ? `Cópia importada sem apagar dados existentes (${added.obligations} obrigações, ${added.payments} pagamentos, ${added.vehicles} veículos, ${added.vehicleExpenses} gastos de veículo adicionados).`
            : 'Ficheiro verificado: todos os registos desta cópia já existem na sua conta.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erro ao importar cópia de segurança.',
      });
    } finally {
      setBusy(false);
    }
  };

  const formatSyncTime = (iso: string | null) => {
    if (!iso) return null;
    try {
      return new Intl.DateTimeFormat('pt-PT', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return null;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-[#111827]">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h2
              id="backup-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Proteção de Dados e Nuvem
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`p-3 rounded-lg border text-xs leading-relaxed ${
                feedback.type === 'error'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Cloud Firestore Sync Section */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Sincronização Permanente na Nuvem
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Ligue a sua conta Google para guardar automaticamente todas as obrigações,
                  pagamentos e veículos na base de dados na nuvem. Os seus dados nunca se perdem em
                  atualizações do aplicativo e ficam disponíveis em qualquer dispositivo.
                </p>
              </div>
            </div>

            {cloudUser ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cloudUser.email}
                      </p>
                      {lastSyncedAt && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Última sincronização: {formatSyncTime(lastSyncedAt)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || cloudSyncing}
                    onClick={() => void handleSyncNow()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${busy || cloudSyncing ? 'animate-spin' : ''}`}
                    />
                    {busy || cloudSyncing ? 'A sincronizar...' : 'Sincronizar Agora'}
                  </button>

                  <button
                    type="button"
                    disabled={busy || cloudSyncing}
                    onClick={() => void handleDisconnect()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <CloudOff className="w-3.5 h-3.5" />
                    Desligar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || cloudSyncing}
                onClick={() => void handleConnect()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Cloud className="w-4 h-4" />
                {busy || cloudSyncing
                  ? 'A ligar conta Google...'
                  : 'Ligar Conta Google para Guardar na Nuvem'}
              </button>
            )}
          </div>

          {/* Local JSON Backup Section */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Cópia de Segurança em Ficheiro (JSON)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Exporte todos os seus registos ({totalRecords} itens atuais) ou importe uma cópia
                anterior. A importação junta apenas os registos em falta, sem apagar o que já tem.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar Cópia (.json)
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar Cópia (.json)
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleFileChange(e)}
              />
            </div>
          </div>

          {/* Automatic Browser Protection Notice */}
          <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <HardDrive className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Proteção automática ativa:
              </span>{' '}
              o aplicativo guarda automaticamente um espelho dos seus dados neste dispositivo e
              restaura-os automaticamente caso o servidor seja reiniciado após alterações de código.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
