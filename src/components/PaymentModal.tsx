import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  type CurrencyCode,
  type Obligation,
} from '../types/finance';
import { formatCurrency, formatShortDate, getTodayISO } from '../lib/financeUtils';

interface PaymentModalProps {
  obligation: Obligation | null;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirm: (options: {
    amount: number;
    paidDate: string;
    note: string;
    advanceDueDate: boolean;
  }) => Promise<void>;
}

export function PaymentModal({
  obligation,
  currency,
  onClose,
  onConfirm,
}: PaymentModalProps) {
  const [amount, setAmount] = useState('0');
  const [paidDate, setPaidDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const [advanceDueDate, setAdvanceDueDate] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!obligation) return;
    const defaultAmt =
      obligation.kind === 'recurring'
        ? obligation.installmentAmount
        : Math.min(obligation.remainingAmount || obligation.installmentAmount, obligation.installmentAmount);
    setAmount(String(defaultAmt));
    setPaidDate(getTodayISO());
    setNote('');
    setAdvanceDueDate(true);
    setErrorMsg(null);
  }, [obligation]);

  if (!obligation) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const numAmt = parseFloat(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErrorMsg('Introduza um valor de pagamento válido superior a zero.');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(paidDate)) {
      setErrorMsg('Selecione uma data de pagamento válida.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({
        amount: numAmt,
        paidDate,
        note: note.trim(),
        advanceDueDate,
      });
      onClose();
    } catch {
      setErrorMsg('Não foi possível registar o pagamento. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const parsedAmount = parseFloat(amount) || 0;
  const projectedRemaining =
    obligation.kind === 'recurring'
      ? obligation.installmentAmount
      : Math.max(0, obligation.remainingAmount - parsedAmount);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 id="payment-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Registar Pagamento
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {obligation.title} · {CATEGORY_META[obligation.category].shortLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Vencimento atual</span>
              <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {formatShortDate(obligation.nextDueDate)}
              </span>
            </div>
            {obligation.kind !== 'recurring' && (
              <div className="text-right">
                <span className="text-slate-500 dark:text-slate-400 block">Saldo após pagamento</span>
                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                  {formatCurrency(projectedRemaining, currency)}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Valor Pago ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Data do Pagamento *
              </label>
              <input
                type="date"
                required
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
              />
            </div>
          </div>

          {obligation.kind === 'card_debt' && obligation.remainingAmount > obligation.installmentAmount && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setAmount(String(obligation.installmentAmount))}
                className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Prestação ({formatCurrency(obligation.installmentAmount, currency)})
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(obligation.remainingAmount))}
                className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Quitar Tudo ({formatCurrency(obligation.remainingAmount, currency)})
              </button>
            </div>
          )}

          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={advanceDueDate}
              onChange={(e) => setAdvanceDueDate(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-600"
            />
            <span>Avançar próximo vencimento em 1 mês automaticamente</span>
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Nota ou Comprovativo (opcional)
            </label>
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.PAYMENT_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: Débito direto, Transferência MB Way"
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'A registar...' : 'Confirmar Pagamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
