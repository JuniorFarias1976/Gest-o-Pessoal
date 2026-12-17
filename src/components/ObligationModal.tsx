import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  CONTRACT_PERIOD_META,
  KIND_META,
  type ContractPeriod,
  type CurrencyCode,
  type Obligation,
  type ObligationCategory,
  type ObligationKind,
  type ObligationStatus,
} from '../types/finance';
import { addMonthsISO, formatCurrency, getTodayISO } from '../lib/financeUtils';
import type { ObligationDraftInput } from '../lib/apiClient';
import { DateInput } from './DateInput';

interface ObligationModalProps {
  isOpen: boolean;
  editing: Obligation | null;
  defaultAlertDays: number;
  currency: CurrencyCode;
  enabledCategories: ObligationCategory[];
  onClose: () => void;
  onSave: (draft: ObligationDraftInput) => Promise<void>;
  onRequestRenew?: (ob: Obligation) => void;
}

const inputClass =
  'w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500';
const inputMonoClass = `${inputClass} font-mono tabular-nums`;

export function ObligationModal({
  isOpen,
  editing,
  defaultAlertDays,
  currency,
  enabledCategories,
  onClose,
  onSave,
  onRequestRenew,
}: ObligationModalProps) {
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('');
  const [category, setCategory] = useState<ObligationCategory>(
    enabledCategories[0] ?? 'cards',
  );
  const [kind, setKind] = useState<ObligationKind>('installment');
  const [installmentAmount, setInstallmentAmount] = useState('100');
  const [downPayment, setDownPayment] = useState('0');
  const [totalAmount, setTotalAmount] = useState('1200');
  const [remainingAmount, setRemainingAmount] = useState('1200');
  const [totalInstallments, setTotalInstallments] = useState('12');
  const [paidInstallments, setPaidInstallments] = useState('0');
  const [interestRateMonthly, setInterestRateMonthly] = useState('0');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [nextDueDate, setNextDueDate] = useState(getTodayISO());
  const [contractPeriod, setContractPeriod] = useState<ContractPeriod>('monthly');
  const [contractEndDate, setContractEndDate] = useState(addMonthsISO(getTodayISO(), 1));
  const [contractEndManuallyEdited, setContractEndManuallyEdited] = useState(false);
  const [autoRenew, setAutoRenew] = useState(true);
  const [alertDaysBefore, setAlertDaysBefore] = useState(String(defaultAlertDays));
  const [status, setStatus] = useState<ObligationStatus>('active');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editing) {
      setTitle(editing.title);
      setProvider(editing.provider);
      setCategory(editing.category);
      setKind(editing.kind);
      setInstallmentAmount(String(editing.installmentAmount));
      setDownPayment(String(editing.downPayment ?? 0));
      setTotalAmount(String(editing.totalAmount));
      setRemainingAmount(String(editing.remainingAmount));
      setTotalInstallments(String(editing.totalInstallments));
      setPaidInstallments(String(editing.paidInstallments));
      setInterestRateMonthly(String(editing.interestRateMonthly));
      setStartDate(editing.startDate ?? '');
      setNextDueDate(editing.nextDueDate);
      const loadedPeriod = editing.contractPeriod ?? 'monthly';
      setContractPeriod(loadedPeriod);
      const fallbackEnd =
        editing.kind === 'recurring' && editing.startDate && BLUEPRINT_LIMITS.DATE_PATTERN.test(editing.startDate)
          ? addMonthsISO(editing.startDate, CONTRACT_PERIOD_META[loadedPeriod].months)
          : '';
      setContractEndDate(editing.contractEndDate || fallbackEnd);
      setContractEndManuallyEdited(Boolean(editing.contractEndDate));
      setAutoRenew(editing.autoRenew ?? true);
      setAlertDaysBefore(String(editing.alertDaysBefore));
      setStatus(editing.status);
      setNotes(editing.notes);
    } else {
      const today = getTodayISO();
      setTitle('');
      setProvider('');
      setCategory(enabledCategories[0] ?? 'cards');
      setKind('installment');
      setInstallmentAmount('120');
      setDownPayment('0');
      setTotalAmount('1440');
      setRemainingAmount('1440');
      setTotalInstallments('12');
      setPaidInstallments('0');
      setInterestRateMonthly('0');
      setStartDate(today);
      setNextDueDate(today);
      setContractPeriod('monthly');
      setContractEndDate(addMonthsISO(today, 1));
      setContractEndManuallyEdited(false);
      setAutoRenew(true);
      setAlertDaysBefore(String(defaultAlertDays));
      setStatus('active');
      setNotes('');
    }
    setErrorMsg(null);
  }, [isOpen, editing, defaultAlertDays, enabledCategories]);

  if (!isOpen) return null;

  const recurringMonths = CONTRACT_PERIOD_META[contractPeriod].months;
  const recurringMonthlyFee = Math.max(0, parseFloat(installmentAmount) || 0);
  const recurringContractTotal = Number((recurringMonthlyFee * recurringMonths).toFixed(2));

  const handleKindChange = (newKind: ObligationKind) => {
    setKind(newKind);
    if (!editing) {
      if (newKind === 'recurring') {
        const calcContractTotal = Number(
          ((parseFloat(installmentAmount) || 0) * CONTRACT_PERIOD_META[contractPeriod].months).toFixed(2),
        );
        setDownPayment('0');
        setTotalInstallments('0');
        setPaidInstallments('0');
        setInterestRateMonthly('0');
        setTotalAmount(String(calcContractTotal));
        setRemainingAmount('0');
        if (BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate)) {
          setContractEndDate(addMonthsISO(startDate, CONTRACT_PERIOD_META[contractPeriod].months));
          setContractEndManuallyEdited(false);
        }
      } else if (newKind === 'card_debt') {
        setDownPayment('0');
        setTotalInstallments('0');
        setInterestRateMonthly('1.8');
      } else {
        setTotalInstallments('12');
      }
    }
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (kind === 'recurring' && !contractEndManuallyEdited && BLUEPRINT_LIMITS.DATE_PATTERN.test(val)) {
      setContractEndDate(addMonthsISO(val, CONTRACT_PERIOD_META[contractPeriod].months));
    }
  };

  const handleContractPeriodChange = (nextPeriod: ContractPeriod) => {
    setContractPeriod(nextPeriod);
    if (kind === 'recurring') {
      const calcContractTotal = Number(
        ((parseFloat(installmentAmount) || 0) * CONTRACT_PERIOD_META[nextPeriod].months).toFixed(2),
      );
      setTotalAmount(String(calcContractTotal));
      setRemainingAmount('0');
    }
    if (!contractEndManuallyEdited && BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate)) {
      setContractEndDate(addMonthsISO(startDate, CONTRACT_PERIOD_META[nextPeriod].months));
    }
  };

  const handleInstallmentOrCountChange = (
    newInstallment: string,
    newDownPayment: string,
    newTotalCount: string,
    newPaidCount: string,
  ) => {
    setInstallmentAmount(newInstallment);
    setDownPayment(newDownPayment);
    setTotalInstallments(newTotalCount);
    setPaidInstallments(newPaidCount);
    if (!editing) {
      const instVal = parseFloat(newInstallment) || 0;
      const downVal = Math.max(0, parseFloat(newDownPayment) || 0);
      const totCnt = parseInt(newTotalCount, 10) || 0;
      const paidCnt = parseInt(newPaidCount, 10) || 0;
      if (kind === 'installment' && totCnt > 0) {
        const calcTotal = Number((downVal + instVal * totCnt).toFixed(2));
        const calcRemaining = Number((Math.max(0, totCnt - paidCnt) * instVal).toFixed(2));
        setTotalAmount(String(calcTotal));
        setRemainingAmount(String(calcRemaining));
      } else if (kind === 'recurring') {
        const calcContractTotal = Number(
          (instVal * CONTRACT_PERIOD_META[contractPeriod].months).toFixed(2),
        );
        setTotalAmount(String(calcContractTotal));
        setRemainingAmount('0');
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg('Indique um nome para o compromisso financeiro.');
      return;
    }

    const instAmt = parseFloat(installmentAmount);
    if (!Number.isFinite(instAmt) || instAmt <= 0) {
      setErrorMsg('O valor da prestação ou mensalidade deve ser superior a zero.');
      return;
    }

    if (startDate.trim() !== '' && !BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate)) {
      setErrorMsg('Introduza uma data de início de contrato válida (DD/MM/AAAA).');
      return;
    }

    if (kind === 'recurring' && contractEndDate.trim() !== '' && !BLUEPRINT_LIMITS.DATE_PATTERN.test(contractEndDate)) {
      setErrorMsg('Introduza uma data de término de contrato válida (DD/MM/AAAA).');
      return;
    }

    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(nextDueDate)) {
      setErrorMsg('Introduza uma data de vencimento válida (DD/MM/AAAA).');
      return;
    }

    const downAmt = kind === 'installment' ? Math.max(0, parseFloat(downPayment) || 0) : 0;
    const totAmt =
      kind === 'recurring'
        ? Number((instAmt * CONTRACT_PERIOD_META[contractPeriod].months).toFixed(2))
        : Math.max(0, parseFloat(totalAmount) || 0);
    const remAmt = kind === 'recurring' ? 0 : Math.max(0, parseFloat(remainingAmount) || 0);
    if (kind === 'installment' && totAmt > 0 && downAmt > totAmt) {
      setErrorMsg('O valor de entrada não pode ultrapassar o valor total inicial.');
      return;
    }
    const totInst =
      kind === 'installment'
        ? Math.max(1, parseInt(totalInstallments, 10) || 1)
        : kind === 'card_debt'
          ? Math.max(0, parseInt(totalInstallments, 10) || 0)
          : 0;
    const paidInst = Math.max(0, parseInt(paidInstallments, 10) || 0);
    const interest = Math.max(0, parseFloat(interestRateMonthly) || 0);
    const alertDays = Math.max(0, parseInt(alertDaysBefore, 10) || 0);

    setSubmitting(true);
    try {
      await onSave({
        title: title.trim(),
        provider: provider.trim(),
        category,
        kind,
        installmentAmount: instAmt,
        downPayment: downAmt,
        totalAmount: totAmt,
        remainingAmount: remAmt,
        totalInstallments: totInst,
        paidInstallments: paidInst,
        interestRateMonthly: interest,
        startDate: startDate.trim(),
        nextDueDate,
        contractPeriod: kind === 'recurring' ? contractPeriod : 'monthly',
        contractEndDate: kind === 'recurring' ? contractEndDate.trim() : '',
        autoRenew: kind === 'recurring' ? autoRenew : false,
        alertDaysBefore: alertDays,
        status,
        notes: notes.trim(),
      });
      onClose();
    } catch {
      setErrorMsg('Não foi possível guardar este registo. Verifique os dados e tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="obligation-modal-title"
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 id="obligation-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {editing ? 'Editar Compromisso' : 'Novo Compromisso ou Prestação'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Prestações, dívidas de cartões, ginásio, telecomunicações e outros pagamentos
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nome do Pagamento *
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Cartão Visa, Ginásio, Fibra NOS"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Entidade / Credor
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.PROVIDER_MAX}
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="Ex.: Millennium, Solinca, Vodafone"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ObligationCategory)}
                className={inputClass}
              >
                {(Object.keys(CATEGORY_META) as ObligationCategory[])
                  .filter(
                    (catKey) =>
                      enabledCategories.includes(catKey) || editing?.category === catKey,
                  )
                  .map((catKey) => (
                    <option key={catKey} value={catKey}>
                      {CATEGORY_META[catKey].label}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Modalidade *
              </label>
              <select
                value={kind}
                onChange={(e) => handleKindChange(e.target.value as ObligationKind)}
                className={inputClass}
              >
                {(Object.keys(KIND_META) as ObligationKind[]).map((kKey) => (
                  <option key={kKey} value={kKey}>
                    {KIND_META[kKey].label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{KIND_META[kind].helper}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {kind === 'card_debt'
                  ? `Pagamento Mensal (${currency}) *`
                  : kind === 'recurring'
                    ? `Mensalidade (${currency}) *`
                    : `Valor da Prestação (${currency}) *`}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={installmentAmount}
                onChange={(e) =>
                  handleInstallmentOrCountChange(
                    e.target.value,
                    downPayment,
                    totalInstallments,
                    paidInstallments,
                  )
                }
                className={inputMonoClass}
              />
            </div>

            {kind === 'recurring' ? (
              <div className="sm:col-span-2 flex flex-col justify-center px-4 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Valor Total do Contrato ({recurringMonths}{' '}
                  {recurringMonths === 1 ? 'mês' : 'meses'})
                </span>
                <div className="flex items-baseline justify-between gap-2 mt-0.5 flex-wrap">
                  <span className="text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                    {formatCurrency(recurringContractTotal, currency)}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatCurrency(recurringMonthlyFee, currency)}/mês ·{' '}
                    {CONTRACT_PERIOD_META[contractPeriod].shortLabel}
                  </span>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Saldo Devedor Atual ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={remainingAmount}
                    onChange={(e) => setRemainingAmount(e.target.value)}
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor Total Inicial ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className={inputMonoClass}
                  />
                </div>
              </>
            )}
          </div>

          {kind === 'installment' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Valor de Entrada ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={downPayment}
                  onChange={(e) =>
                    handleInstallmentOrCountChange(
                      installmentAmount,
                      e.target.value,
                      totalInstallments,
                      paidInstallments,
                    )
                  }
                  className={inputMonoClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Total de Prestações
                </label>
                <input
                  type="number"
                  min="1"
                  max={BLUEPRINT_LIMITS.MAX_INSTALLMENTS}
                  value={totalInstallments}
                  onChange={(e) =>
                    handleInstallmentOrCountChange(
                      installmentAmount,
                      downPayment,
                      e.target.value,
                      paidInstallments,
                    )
                  }
                  className={inputMonoClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Prestações Já Pagas
                </label>
                <input
                  type="number"
                  min="0"
                  max={BLUEPRINT_LIMITS.MAX_INSTALLMENTS}
                  value={paidInstallments}
                  onChange={(e) =>
                    handleInstallmentOrCountChange(
                      installmentAmount,
                      downPayment,
                      totalInstallments,
                      e.target.value,
                    )
                  }
                  className={inputMonoClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Juro Mensal (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={BLUEPRINT_LIMITS.MAX_INTEREST}
                  value={interestRateMonthly}
                  onChange={(e) => setInterestRateMonthly(e.target.value)}
                  className={inputMonoClass}
                />
              </div>
            </div>
          )}

          {kind === 'card_debt' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Parcelas no Contrato (0 = rotativo)
                </label>
                <input
                  type="number"
                  min="0"
                  max={BLUEPRINT_LIMITS.MAX_INSTALLMENTS}
                  value={totalInstallments}
                  onChange={(e) => setTotalInstallments(e.target.value)}
                  className={inputMonoClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Parcelas / Pagamentos Pagos
                </label>
                <input
                  type="number"
                  min="0"
                  max={BLUEPRINT_LIMITS.MAX_INSTALLMENTS}
                  value={paidInstallments}
                  onChange={(e) => setPaidInstallments(e.target.value)}
                  className={inputMonoClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Taxa de Juro Mensal (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={BLUEPRINT_LIMITS.MAX_INTEREST}
                  value={interestRateMonthly}
                  onChange={(e) => setInterestRateMonthly(e.target.value)}
                  className={inputMonoClass}
                />
              </div>
            </div>
          )}

          {kind === 'recurring' && (
            <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Tempo de Contrato e Renovação
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Defina a duração do vínculo e como pretende renovar ao terminar
                  </p>
                </div>
                {editing && editing.kind === 'recurring' && editing.status !== 'paid_off' && onRequestRenew && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestRenew(editing);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/70 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Renovar / Alterar Contrato
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Tempo de Contrato *
                  </label>
                  <select
                    value={contractPeriod}
                    onChange={(e) => handleContractPeriodChange(e.target.value as ContractPeriod)}
                    className={inputClass}
                  >
                    {(Object.keys(CONTRACT_PERIOD_META) as ContractPeriod[]).map((pKey) => (
                      <option key={pKey} value={pKey}>
                        {CONTRACT_PERIOD_META[pKey].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Término do Contrato
                  </label>
                  <DateInput
                    value={contractEndDate}
                    onChange={(val) => {
                      setContractEndManuallyEdited(val.trim() !== '');
                      setContractEndDate(val);
                    }}
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Ao Terminar o Contrato
                  </label>
                  <select
                    value={autoRenew ? 'auto' : 'manual'}
                    onChange={(e) => setAutoRenew(e.target.value === 'auto')}
                    className={inputClass}
                  >
                    <option value="auto">Renovar com o mesmo período</option>
                    <option value="manual">Confirmar ou alterar período</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Data de Início do Contrato
              </label>
              <DateInput
                value={startDate}
                onChange={handleStartDateChange}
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Alertar com Antecedência (dias)
              </label>
              <input
                type="number"
                min="0"
                max={BLUEPRINT_LIMITS.MAX_ALERT_DAYS}
                value={alertDaysBefore}
                onChange={(e) => setAlertDaysBefore(e.target.value)}
                className={inputMonoClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Estado
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ObligationStatus)}
                className={inputClass}
              >
                <option value="active">Ativo</option>
                <option value="paused">Pausado</option>
                {editing && <option value="paid_off">Quitado</option>}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Observações
            </label>
            <textarea
              rows={2}
              maxLength={BLUEPRINT_LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Referência de pagamento, IBAN, condições de cancelamento ou nota do plano..."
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
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'A guardar...' : editing ? 'Guardar Alterações' : 'Adicionar Compromisso'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
