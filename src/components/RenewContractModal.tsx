import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  CONTRACT_PERIOD_META,
  type ContractPeriod,
  type CurrencyCode,
  type Obligation,
} from '../types/finance';
import {
  addMonthsISO,
  formatCurrency,
  formatShortDate,
  getTodayISO,
} from '../lib/financeUtils';
import type { RenewContractInput } from '../lib/apiClient';
import { DateInput } from './DateInput';

interface RenewContractModalProps {
  obligation: Obligation | null;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirm: (id: string, input: RenewContractInput) => Promise<void>;
}

const inputClass =
  'w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500';
const inputMonoClass = `${inputClass} font-mono tabular-nums`;

const PERIOD_OPTIONS: ContractPeriod[] = ['monthly', 'quarterly', 'semiannual', 'annual'];

export function RenewContractModal({
  obligation,
  currency,
  onClose,
  onConfirm,
}: RenewContractModalProps) {
  const [renewMode, setRenewMode] = useState<'same' | 'change'>('same');
  const [contractPeriod, setContractPeriod] = useState<ContractPeriod>('monthly');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [contractEndDate, setContractEndDate] = useState(addMonthsISO(getTodayISO(), 1));
  const [endManuallyEdited, setEndManuallyEdited] = useState(false);
  const [nextDueDate, setNextDueDate] = useState(getTodayISO());
  const [installmentAmount, setInstallmentAmount] = useState('0');
  const [autoRenew, setAutoRenew] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!obligation) return;
    const currentPeriod: ContractPeriod = obligation.contractPeriod ?? 'monthly';
    const nextStart = obligation.contractEndDate || obligation.startDate || getTodayISO();
    const nextEnd = addMonthsISO(nextStart, CONTRACT_PERIOD_META[currentPeriod].months);

    setRenewMode('same');
    setContractPeriod(currentPeriod);
    setStartDate(nextStart);
    setContractEndDate(nextEnd);
    setEndManuallyEdited(false);
    setNextDueDate(obligation.nextDueDate || getTodayISO());
    setInstallmentAmount(String(obligation.installmentAmount));
    setAutoRenew(obligation.autoRenew ?? true);
    setNotes(obligation.notes ?? '');
    setErrorMsg(null);
  }, [obligation]);

  if (!obligation) return null;

  const currentPeriod: ContractPeriod = obligation.contractPeriod ?? 'monthly';
  const effectivePeriod = renewMode === 'same' ? currentPeriod : contractPeriod;
  const effectiveMonths = CONTRACT_PERIOD_META[effectivePeriod].months;
  const projectedMonthlyFee = Math.max(0, parseFloat(installmentAmount) || 0);
  const projectedCycleTotal = Number((projectedMonthlyFee * effectiveMonths).toFixed(2));

  const handleModeChange = (mode: 'same' | 'change') => {
    setRenewMode(mode);
    const targetPeriod = mode === 'same' ? currentPeriod : contractPeriod;
    if (mode === 'same') {
      setContractPeriod(currentPeriod);
    }
    if (!endManuallyEdited && BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate)) {
      setContractEndDate(addMonthsISO(startDate, CONTRACT_PERIOD_META[targetPeriod].months));
    }
  };

  const handlePeriodSelect = (period: ContractPeriod) => {
    setContractPeriod(period);
    if (!endManuallyEdited && BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate)) {
      setContractEndDate(addMonthsISO(startDate, CONTRACT_PERIOD_META[period].months));
    }
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (!endManuallyEdited && BLUEPRINT_LIMITS.DATE_PATTERN.test(val)) {
      setContractEndDate(addMonthsISO(val, CONTRACT_PERIOD_META[effectivePeriod].months));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate)) {
      setErrorMsg('Introduza uma nova data de início válida (DD/MM/AAAA).');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(contractEndDate)) {
      setErrorMsg('Introduza uma data de término do contrato válida (DD/MM/AAAA).');
      return;
    }
    if (contractEndDate < startDate) {
      setErrorMsg('A data de término do contrato não pode ser anterior ao início.');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(nextDueDate)) {
      setErrorMsg('Introduza uma data de próximo vencimento válida (DD/MM/AAAA).');
      return;
    }
    const fee = parseFloat(installmentAmount);
    if (!Number.isFinite(fee) || fee <= 0) {
      setErrorMsg('O valor da mensalidade deve ser superior a zero.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(obligation.id, {
        contractPeriod: effectivePeriod,
        startDate,
        contractEndDate,
        nextDueDate,
        installmentAmount: fee,
        autoRenew,
        notes: notes.trim(),
      });
      onClose();
    } catch {
      setErrorMsg('Não foi possível renovar o contrato. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="renew-contract-modal-title"
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg overflow-hidden my-6">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="renew-contract-modal-title"
              className="text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Renovar Contrato de Mensalidade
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Contrato atual</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {CONTRACT_PERIOD_META[currentPeriod].label}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-slate-400 block">Mensalidade atual</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(obligation.installmentAmount, currency)}
              </span>
            </div>
            {(obligation.startDate || obligation.contractEndDate) && (
              <div className="col-span-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                <span>
                  {obligation.startDate ? `Início: ${formatShortDate(obligation.startDate)}` : 'Início: —'}
                </span>
                <span>
                  {obligation.contractEndDate
                    ? `Término: ${formatShortDate(obligation.contractEndDate)}`
                    : 'Sem término definido'}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Opção de Renovação
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleModeChange('same')}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  renewMode === 'same'
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Mesmo período
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Manter {CONTRACT_PERIOD_META[currentPeriod].label}
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('change')}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  renewMode === 'change'
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Alterar período
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Escolher mensal, trimestral, semestral ou anual
                </div>
              </button>
            </div>
          </div>

          {renewMode === 'change' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Novo Tempo de Contrato *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PERIOD_OPTIONS.map((period) => {
                  const selected = contractPeriod === period;
                  return (
                    <button
                      key={period}
                      type="button"
                      onClick={() => handlePeriodSelect(period)}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {CONTRACT_PERIOD_META[period].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Início do Novo Ciclo *
              </label>
              <DateInput
                required
                value={startDate}
                onChange={handleStartDateChange}
                className={inputMonoClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Término do Novo Ciclo *
              </label>
              <DateInput
                required
                value={contractEndDate}
                onChange={(val) => {
                  setEndManuallyEdited(true);
                  setContractEndDate(val);
                }}
                className={inputMonoClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Valor da Mensalidade ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={installmentAmount}
                onChange={(e) => setInstallmentAmount(e.target.value)}
                className={inputMonoClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Próximo Vencimento *
              </label>
              <DateInput
                required
                value={nextDueDate}
                onChange={setNextDueDate}
                className={inputMonoClass}
              />
            </div>
          </div>

          <div className="px-3.5 py-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-900/60 flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                Valor Total do Novo Ciclo ({effectiveMonths}{' '}
                {effectiveMonths === 1 ? 'mês' : 'meses'})
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {formatCurrency(projectedMonthlyFee, currency)}/mês ·{' '}
                {CONTRACT_PERIOD_META[effectivePeriod].shortLabel}
              </span>
            </div>
            <span className="text-base font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300 shrink-0">
              {formatCurrency(projectedCycleTotal, currency)}
            </span>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRenew}
              onChange={(e) => setAutoRenew(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-600"
            />
            <span>
              Renovar automaticamente com o período {CONTRACT_PERIOD_META[effectivePeriod].shortLabel.toLowerCase()} ao terminar
            </span>
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Observações da Renovação (opcional)
            </label>
            <textarea
              rows={2}
              maxLength={BLUEPRINT_LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Fidelização, reajuste de tarifa ou nota do contrato..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500 resize-none"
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
              <RefreshCw className="w-4 h-4" />
              {submitting ? 'A renovar...' : 'Confirmar Renovação'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
