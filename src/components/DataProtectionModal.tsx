import { Download, HardDrive, ShieldCheck, Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import type { WorkspaceRestorePayload } from '../lib/apiClient';
import { parseBackupJsonText } from '../lib/persistentMirror';

interface DataProtectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  recordSummary: {
    obligations: number;
    payments: number;
    vehicles: number;
    vehicleExpenses: number;
    properties: number;
    propertyExpenses: number;
  };
  onExportBackup: () => void;
  onImportBackup: (
    payload: WorkspaceRestorePayload,
  ) => Promise<{
    obligations: number;
    payments: number;
    vehicles: number;
    vehicleExpenses: number;
    properties: number;
    propertyExpenses: number;
  }>;
}

export function DataProtectionModal({
  isOpen,
  onClose,
  recordSummary,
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
    recordSummary.vehicleExpenses +
    recordSummary.properties +
    recordSummary.propertyExpenses;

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
        added.obligations +
        added.payments +
        added.vehicles +
        added.vehicleExpenses +
        added.properties +
        added.propertyExpenses;
      setFeedback({
        type: 'success',
        text:
          totalAdded > 0
            ? `Cópia importada sem apagar dados existentes (${added.obligations} obrigações, ${added.payments} pagamentos, ${added.vehicles} veículos, ${added.vehicleExpenses} gastos de veículo, ${added.properties} imóveis, ${added.propertyExpenses} gastos de imóvel adicionados).`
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
            <HardDrive className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h2
              id="backup-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Cópia de Segurança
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

          {/* Cloud Real-Time Sync Info */}
          <div className="flex items-start gap-2.5 px-4 py-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Sincronização em tempo real na nuvem:
              </span>{' '}
              todos os lançamentos, pagamentos, despesas de veículos e gastos de imóveis ficam
              guardados na mesma base de dados partilhada entre telemóvel e computador. Qualquer
              alteração feita num dispositivo aparece automaticamente nos restantes dispositivos
              ligados à mesma conta, sem precisar de conta Google ou email.
            </p>
          </div>

          {/* Local JSON Backup Section */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Exportar ou Importar Ficheiro (JSON)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Guarde uma cópia de segurança dos seus registos ({totalRecords} itens atuais) ou
                importe uma cópia anterior. A importação adiciona apenas os registos em falta, sem
                apagar o que já tem.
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
        </div>
      </div>
    </div>
  );
}
