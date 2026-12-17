import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  CONTRACT_PERIOD_META,
  type CurrencyCode,
  type Obligation,
} from '../types/finance';
import {
  formatCurrency,
  formatShortDate,
  getRecurringContractTotal,
  getTodayISO,
} from '../lib/financeUtils';
import { DateInput } from './DateInput';

interface PaymentModalProps {
  obligation: Obligation | null;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirm: (options: {
    amount: number;
    paidDate: string;
    note: string;
    advanceDueDate: boolean;
    installmentsCount?: number;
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
  const [paymentMode, setPaymentMode] = useState<'installments' | 'extra'>('installments');
  const [installmentsCount, setInstallmentsCount] = useState('1');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!obligation) return;
    const defaultAmt =
      obligation.kind === 'recurring'
        ? obligation.installmentAmount
        : Math.min(
            obligation.remainingAmount || obligation.installmentAmount,
            obligation.installmentAmount,
          );
    setAmount(String(Number(defaultAmt.toFixed(2))));
    setPaidDate(getTodayISO());
    setNote('');
    setAdvanceDueDate(true);
    setPaymentMode('installments');
    setInstallmentsCount('1');
    setErrorMsg(null);
  }, [obligation]);

  if (!obligation) return null;

  const isDebt = obligation.kind !== 'recurring';
  const hasContractInstallments = isDebt && obligation.totalInstallments > 0;
  const remainingInstallments = hasContractInstallments
    ? Math.max(0, obligation.totalInstallments - obligation.paidInstallments)
    : 0;

  const effectiveInstallmentsCount = !isDebt
    ? 1
    : paymentMode === 'extra'
      ? 0
      : hasContractInstallments
        ? Math.min(
            Math.max(1, remainingInstallments),
            Math.max(1, parseInt(installmentsCount, 10) || 1),
          )
        : 1;

  const handleModeChange = (nextMode: 'installments' | 'extra') => {
    setPaymentMode(nextMode);
    if (nextMode === 'extra') {
      setAdvanceDueDate(false);
    } else {
      setAdvanceDueDate(true);
      const cnt = Math.min(
        Math.max(1, remainingInstallments),
        Math.max(1, parseInt(installmentsCount, 10) || 1),
      );
      const suggested = Math.min(
        obligation.remainingAmount || obligation.installmentAmount * cnt,
        obligation.installmentAmount * cnt,
      );
      setAmount(String(Number(suggested.toFixed(2))));
    }
  };

  const handleInstallmentsCountChange = (val: string) => {
    setInstallmentsCount(val);
    const parsed = parseInt(val, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      const clamped = Math.min(Math.max(1, remainingInstallments), parsed);
      const suggested = Math.min(
        obligation.remainingAmount || obligation.installmentAmount * clamped,
        obligation.installmentAmount * clamped,
      );
      setAmount(String(Number(suggested.toFixed(2))));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const numAmt = parseFloat(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErrorMsg('Introduza um valor de pagamento válido superior a zero.');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(paidDate)) {
      setErrorMsg('Introduza uma data de pagamento válida (DD/MM/AAAA).');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({
        amount: numAmt,
        paidDate,
        note: note.trim(),
        advanceDueDate,
        installmentsCount: effectiveInstallmentsCount,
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
      : Math.max(0, Number((obligation.remainingAmount - parsedAmount).toFixed(2)));
  const contractedDebt =
    obligation.totalAmount > 0 ? obligation.totalAmount : obligation.remainingAmount;
  const alreadyAbated = Math.max(0, contractedDebt - obligation.remainingAmount);
  const projectedPaidInstallments = hasContractInstallments
    ? Math.min(obligation.totalInstallments, obligation.paidInstallments + effectiveInstallmentsCount)
    : obligation.paidInstallments + effectiveInstallmentsCount;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden my-6">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="payment-modal-title"
              className="text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              {isDebt ? 'Abater Dívida / Pagamento' : 'Registar Pagamento'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {obligation.title} · {CATEGORY_META[obligation.category].shortLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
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

          <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Vencimento atual</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatShortDate(obligation.nextDueDate)}
                </span>
                {obligation.startDate && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-mono tabular-nums mt-0.5">
                    Início do contrato: {formatShortDate(obligation.startDate)}
                  </span>
                )}
              </div>
              {!isDebt && (
                <div className="text-right">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Contrato {CONTRACT_PERIOD_META[obligation.contractPeriod ?? 'monthly'].shortLabel}
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums block">
                    Total: {formatCurrency(getRecurringContractTotal(obligation), currency)}
                  </span>
                  {obligation.contractEndDate ? (
                    <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      Até {formatShortDate(obligation.contractEndDate)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {obligation.autoRenew ? 'Renovação automática' : 'Renovação manual'}
                    </span>
                  )}
                </div>
              )}
              {isDebt && (
                <div className="text-right">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Saldo após abatimento
                  </span>
                  <span className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                    {formatCurrency(projectedRemaining, currency)}
                  </span>
                </div>
              )}
            </div>

            {isDebt && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Dívida do contrato</span>
                  <span className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                    {formatCurrency(contractedDebt, currency)}
                  </span>
                  {(obligation.downPayment ?? 0) > 0 && (
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 block font-mono tabular-nums">
                      Entrada inicial: {formatCurrency(obligation.downPayment, currency)}
                    </span>
                  )}
                  {alreadyAbated > 0 && (
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 block font-mono tabular-nums">
                      Já abatido: {formatCurrency(alreadyAbated, currency)}
                    </span>
                  )}
                </div>
                {hasContractInstallments && (
                  <div className="text-right">
                    <span className="text-slate-500 dark:text-slate-400 block">
                      Parcelas do contrato
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {obligation.paidInstallments}/{obligation.totalInstallments} →{' '}
                      {projectedPaidInstallments}/{obligation.totalInstallments}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-mono tabular-nums">
                      Faltarão {Math.max(0, obligation.totalInstallments - projectedPaidInstallments)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {hasContractInstallments && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleModeChange('installments')}
                  className={`py-1.5 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    paymentMode === 'installments'
                      ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Pagar Parcela(s)
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('extra')}
                  className={`py-1.5 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    paymentMode === 'extra'
                      ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Amortização Extra
                </button>
              </div>

              {paymentMode === 'installments' && remainingInstallments > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Quantas parcelas está a pagar agora? (restam {remainingInstallments})
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={remainingInstallments}
                    value={installmentsCount}
                    onChange={(e) => handleInstallmentsCountChange(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Valor a Abater ({currency}) *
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
              <DateInput
                required
                value={paidDate}
                onChange={setPaidDate}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
              />
            </div>
          </div>

          {isDebt && obligation.remainingAmount > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setPaymentMode('installments');
                  setInstallmentsCount('1');
                  setAmount(
                    String(
                      Number(
                        Math.min(obligation.remainingAmount, obligation.installmentAmount).toFixed(
                          2,
                        ),
                      ),
                    ),
                  );
                }}
                className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                1 Parcela ({formatCurrency(obligation.installmentAmount, currency)})
              </button>
              {obligation.remainingAmount > obligation.installmentAmount && (
                <button
                  type="button"
                  onClick={() => {
                    if (hasContractInstallments && remainingInstallments > 0) {
                      setPaymentMode('installments');
                      setInstallmentsCount(String(remainingInstallments));
                    }
                    setAmount(String(Number(obligation.remainingAmount.toFixed(2))));
                  }}
                  className="px-2.5 py-1 text-xs font-medium bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-teal-800 dark:text-teal-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Quitar Restante ({formatCurrency(obligation.remainingAmount, currency)})
                </button>
              )}
            </div>
          )}

          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={advanceDueDate}
              onChange={(e) => setAdvanceDueDate(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-600"
            />
            <span>
              {effectiveInstallmentsCount > 1
                ? `Avançar próximo vencimento em ${effectiveInstallmentsCount} meses`
                : 'Avançar próximo vencimento em 1 mês automaticamente'}
            </span>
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
              {submitting ? 'A registar...' : isDebt ? 'Confirmar Abatimento' : 'Confirmar Pagamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
