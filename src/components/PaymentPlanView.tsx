import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Pencil,
  Plus,
  Save,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { ObligationDraftInput } from '../lib/apiClient';
import {
  computePaymentPlan,
  formatCurrency,
  formatShortDate,
  getTodayISO,
} from '../lib/financeUtils';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  STRATEGY_META,
  type CurrencyCode,
  type Obligation,
  type ObligationCategory,
  type PaymentRecord,
  type PayoffStrategy,
  type UserPlanSettings,
} from '../types/finance';
import { DateInput } from './DateInput';

interface PaymentPlanViewProps {
  obligations: Obligation[];
  payments: PaymentRecord[];
  settings: UserPlanSettings;
  enabledCategories: ObligationCategory[];
  onSaveSettings: (updates: {
    monthlyBudget: number;
    payoffStrategy: PayoffStrategy;
    defaultAlertDays: number;
    currency: CurrencyCode;
  }) => Promise<void>;
  onAddDebt: (draft: ObligationDraftInput) => Promise<void>;
  onEditObligation: (ob: Obligation) => void;
  onPayClick: (ob: Obligation) => void;
}

const inputClass =
  'w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500';
const inputMonoClass = `${inputClass} font-mono tabular-nums`;

export function PaymentPlanView({
  obligations,
  payments,
  settings,
  enabledCategories,
  onSaveSettings,
  onAddDebt,
  onEditObligation,
  onPayClick,
}: PaymentPlanViewProps) {
  const [budgetInput, setBudgetInput] = useState(String(settings.monthlyBudget));
  const [strategy, setStrategy] = useState<PayoffStrategy>(settings.payoffStrategy);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Debt contracts filter & expanded payment history per debt
  const [debtFilter, setDebtFilter] = useState<'active' | 'paid_off' | 'all'>('active');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

  // New Debt Contract modal state
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [debtTitle, setDebtTitle] = useState('');
  const [debtProvider, setDebtProvider] = useState('');
  const [debtCategory, setDebtCategory] = useState<ObligationCategory>(
    enabledCategories.includes('financing')
      ? 'financing'
      : enabledCategories[0] ?? 'cards',
  );
  const [debtTotalAmount, setDebtTotalAmount] = useState('');
  const [debtDownPayment, setDebtDownPayment] = useState('0');
  const [debtTotalInstallments, setDebtTotalInstallments] = useState('12');
  const [debtInstallmentAmount, setDebtInstallmentAmount] = useState('');
  const [installmentManuallyEdited, setInstallmentManuallyEdited] = useState(false);
  const [debtPaidInstallments, setDebtPaidInstallments] = useState('0');
  const [debtAlreadyPaidAmount, setDebtAlreadyPaidAmount] = useState('0');
  const [paidAmountManuallyEdited, setPaidAmountManuallyEdited] = useState(false);
  const [debtInterestRate, setDebtInterestRate] = useState('0');
  const [debtStartDate, setDebtStartDate] = useState(getTodayISO());
  const [debtNextDueDate, setDebtNextDueDate] = useState(getTodayISO());
  const [debtNotes, setDebtNotes] = useState('');
  const [debtSaving, setDebtSaving] = useState(false);
  const [debtError, setDebtError] = useState<string | null>(null);

  useEffect(() => {
    setBudgetInput(String(settings.monthlyBudget));
    setStrategy(settings.payoffStrategy);
    setCurrency(settings.currency);
  }, [settings.monthlyBudget, settings.payoffStrategy, settings.currency]);

  const numericBudget = Math.max(0, parseFloat(budgetInput) || 0);

  const plan = useMemo(
    () => computePaymentPlan(obligations, numericBudget, strategy),
    [obligations, numericBudget, strategy],
  );

  const debtObligations = useMemo(
    () => obligations.filter((o) => o.kind !== 'recurring'),
    [obligations],
  );

  const filteredDebts = useMemo(() => {
    return debtObligations.filter((o) => {
      if (debtFilter === 'active') return o.status !== 'paid_off';
      if (debtFilter === 'paid_off') return o.status === 'paid_off';
      return true;
    });
  }, [debtObligations, debtFilter]);

  const debtTotals = useMemo(() => {
    let totalContracted = 0;
    let totalRemaining = 0;
    let totalAbated = 0;
    let totalInstallmentsContracted = 0;
    let totalInstallmentsPaid = 0;

    for (const ob of debtObligations) {
      const contracted = ob.totalAmount > 0 ? ob.totalAmount : ob.remainingAmount;
      const remaining = ob.status === 'paid_off' ? 0 : Math.max(0, ob.remainingAmount);
      const abated = Math.max(0, contracted - remaining);
      totalContracted += contracted;
      totalRemaining += remaining;
      totalAbated += abated;
      if (ob.totalInstallments > 0) {
        totalInstallmentsContracted += ob.totalInstallments;
        totalInstallmentsPaid += Math.min(ob.totalInstallments, ob.paidInstallments);
      }
    }

    return {
      totalContracted,
      totalRemaining,
      totalAbated,
      totalInstallmentsContracted,
      totalInstallmentsPaid,
    };
  }, [debtObligations]);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveSettings({
        monthlyBudget: numericBudget,
        payoffStrategy: strategy,
        defaultAlertDays: settings.defaultAlertDays,
        currency,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const openNewDebtModal = () => {
    setDebtTitle('');
    setDebtProvider('');
    setDebtCategory(
      enabledCategories.includes('financing')
        ? 'financing'
        : enabledCategories[0] ?? 'cards',
    );
    setDebtTotalAmount('');
    setDebtDownPayment('0');
    setDebtTotalInstallments('12');
    setDebtInstallmentAmount('');
    setInstallmentManuallyEdited(false);
    setDebtPaidInstallments('0');
    setDebtAlreadyPaidAmount('0');
    setPaidAmountManuallyEdited(false);
    setDebtInterestRate('0');
    setDebtStartDate(getTodayISO());
    setDebtNextDueDate(getTodayISO());
    setDebtNotes('');
    setDebtError(null);
    setDebtModalOpen(true);
  };

  const recalcFromDebtAndInstallments = (
    nextTotalStr: string,
    nextDownStr: string,
    nextCountStr: string,
    nextPaidCountStr: string,
    keepManualInst: boolean,
    keepManualPaid: boolean,
    currentInstStr: string,
  ) => {
    const totalNum = parseFloat(nextTotalStr) || 0;
    const rawDown = Math.max(0, parseFloat(nextDownStr) || 0);
    const downNum = totalNum > 0 ? Math.min(totalNum, rawDown) : rawDown;
    const financedNum = Math.max(0, totalNum - downNum);
    const countNum = Math.max(0, parseInt(nextCountStr, 10) || 0);
    const paidNum = Math.max(0, parseInt(nextPaidCountStr, 10) || 0);

    let instVal = parseFloat(currentInstStr) || 0;
    if (!keepManualInst) {
      if (financedNum > 0 && countNum > 0) {
        instVal = Number((financedNum / countNum).toFixed(2));
        setDebtInstallmentAmount(String(instVal));
      } else {
        setDebtInstallmentAmount('');
        instVal = 0;
      }
    }

    if (!keepManualPaid) {
      if (paidNum > 0 && instVal > 0) {
        const abated = Math.min(
          financedNum > 0 ? financedNum : instVal * paidNum,
          Number((instVal * paidNum).toFixed(2)),
        );
        setDebtAlreadyPaidAmount(String(abated));
      } else {
        setDebtAlreadyPaidAmount('0');
      }
    }
  };

  const handleDebtTotalChange = (val: string) => {
    setDebtTotalAmount(val);
    recalcFromDebtAndInstallments(
      val,
      debtDownPayment,
      debtTotalInstallments,
      debtPaidInstallments,
      installmentManuallyEdited,
      paidAmountManuallyEdited,
      debtInstallmentAmount,
    );
  };

  const handleDebtDownPaymentChange = (val: string) => {
    setDebtDownPayment(val);
    recalcFromDebtAndInstallments(
      debtTotalAmount,
      val,
      debtTotalInstallments,
      debtPaidInstallments,
      installmentManuallyEdited,
      paidAmountManuallyEdited,
      debtInstallmentAmount,
    );
  };

  const handleDebtTotalInstallmentsChange = (val: string) => {
    setDebtTotalInstallments(val);
    recalcFromDebtAndInstallments(
      debtTotalAmount,
      debtDownPayment,
      val,
      debtPaidInstallments,
      installmentManuallyEdited,
      paidAmountManuallyEdited,
      debtInstallmentAmount,
    );
  };

  const handleDebtInstallmentAmountChange = (val: string) => {
    setDebtInstallmentAmount(val);
    setInstallmentManuallyEdited(true);
    if (!paidAmountManuallyEdited) {
      const instVal = parseFloat(val) || 0;
      const paidCnt = Math.max(0, parseInt(debtPaidInstallments, 10) || 0);
      const totVal = parseFloat(debtTotalAmount) || 0;
      const downVal = Math.max(0, parseFloat(debtDownPayment) || 0);
      const financedVal = Math.max(0, totVal - Math.min(totVal, downVal));
      if (paidCnt > 0 && instVal > 0) {
        const abated = Math.min(
          financedVal > 0 ? financedVal : instVal * paidCnt,
          Number((instVal * paidCnt).toFixed(2)),
        );
        setDebtAlreadyPaidAmount(String(abated));
      }
    }
  };

  const handleDebtPaidInstallmentsChange = (val: string) => {
    setDebtPaidInstallments(val);
    recalcFromDebtAndInstallments(
      debtTotalAmount,
      debtDownPayment,
      debtTotalInstallments,
      val,
      installmentManuallyEdited,
      paidAmountManuallyEdited,
      debtInstallmentAmount,
    );
  };

  const parsedTotalDebt = Math.max(0, parseFloat(debtTotalAmount) || 0);
  const rawDownPayment = Math.max(0, parseFloat(debtDownPayment) || 0);
  const parsedDownPayment = Math.min(parsedTotalDebt, rawDownPayment);
  const financedAfterDown = Math.max(0, Number((parsedTotalDebt - parsedDownPayment).toFixed(2)));
  const parsedTotalInstallments = Math.max(
    1,
    Math.min(BLUEPRINT_LIMITS.MAX_INSTALLMENTS, parseInt(debtTotalInstallments, 10) || 1),
  );
  const parsedPaidInstallments = Math.max(
    0,
    Math.min(parsedTotalInstallments, parseInt(debtPaidInstallments, 10) || 0),
  );
  const parsedAlreadyPaid = Math.max(
    0,
    Math.min(financedAfterDown, parseFloat(debtAlreadyPaidAmount) || 0),
  );
  const previewRemainingDebt = Math.max(
    0,
    Number((financedAfterDown - parsedAlreadyPaid).toFixed(2)),
  );
  const previewInstallmentValue =
    parseFloat(debtInstallmentAmount) > 0
      ? parseFloat(debtInstallmentAmount)
      : financedAfterDown > 0
        ? Number((financedAfterDown / parsedTotalInstallments).toFixed(2))
        : 0;

  const handleCreateDebtSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setDebtError(null);

    if (!debtTitle.trim()) {
      setDebtError('Indique o nome da dívida ou contrato.');
      return;
    }
    if (parsedTotalDebt <= 0) {
      setDebtError('Indique o valor total da dívida superior a zero.');
      return;
    }
    if (rawDownPayment > parsedTotalDebt) {
      setDebtError('O valor de entrada não pode ser superior ao valor total da dívida.');
      return;
    }
    if (rawDownPayment >= parsedTotalDebt) {
      setDebtError('Para contratos em prestações, o valor de entrada deve ser inferior ao valor total da dívida.');
      return;
    }
    if (parsedTotalInstallments < 1) {
      setDebtError('Indique o total de parcelas estipulado no contrato (mínimo 1).');
      return;
    }
    if (previewInstallmentValue <= 0) {
      setDebtError('O valor da parcela deve ser superior a zero.');
      return;
    }
    if (debtStartDate.trim() !== '' && !BLUEPRINT_LIMITS.DATE_PATTERN.test(debtStartDate)) {
      setDebtError('Introduza uma data válida no formato DD/MM/AAAA para a data de início do contrato.');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(debtNextDueDate)) {
      setDebtError('Introduza uma data válida no formato DD/MM/AAAA para o próximo vencimento.');
      return;
    }

    const isAlreadyPaidOff =
      previewRemainingDebt <= 0.01 || parsedPaidInstallments >= parsedTotalInstallments;

    setDebtSaving(true);
    try {
      await onAddDebt({
        title: debtTitle.trim(),
        provider: debtProvider.trim(),
        category: debtCategory,
        kind: 'installment',
        installmentAmount: Number(previewInstallmentValue.toFixed(2)),
        downPayment: Number(parsedDownPayment.toFixed(2)),
        totalAmount: Number(parsedTotalDebt.toFixed(2)),
        remainingAmount: isAlreadyPaidOff ? 0 : previewRemainingDebt,
        totalInstallments: parsedTotalInstallments,
        paidInstallments: parsedPaidInstallments,
        interestRateMonthly: Math.max(0, parseFloat(debtInterestRate) || 0),
        startDate: debtStartDate.trim(),
        nextDueDate: debtNextDueDate,
        alertDaysBefore: settings.defaultAlertDays,
        status: isAlreadyPaidOff ? 'paid_off' : 'active',
        notes: debtNotes.trim(),
      });
      setDebtModalOpen(false);
    } catch (error) {
      setDebtError(
        error instanceof Error ? error.message : 'Não foi possível registar a dívida no plano.',
      );
    } finally {
      setDebtSaving(false);
    }
  };

  const obligationById = useMemo(() => {
    const map: Record<string, Obligation> = {};
    for (const o of obligations) map[o.id] = o;
    return map;
  }, [obligations]);

  const paymentsByObligationId = useMemo(() => {
    const map: Record<string, PaymentRecord[]> = {};
    for (const p of payments) {
      if (!map[p.obligationId]) map[p.obligationId] = [];
      map[p.obligationId].push(p);
    }
    return map;
  }, [payments]);

  const toggleHistory = (obligationId: string) => {
    setExpandedHistoryIds((prev) => ({
      ...prev,
      [obligationId]: !prev[obligationId],
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Plano de Pagamentos e Quitação
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Registe o valor da dívida, o total de parcelas do contrato e vá abatendo conforme efetua os pagamentos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openNewDebtModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova Dívida / Contrato
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {savedNotice ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Save className="w-4 h-4" />}
            {saving ? 'A guardar...' : savedNotice ? 'Plano Guardado' : 'Guardar Plano'}
          </button>
        </div>
      </div>

      {/* Debt Contracts & Abatement Section (Primary Above-the-Fold Section) */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Dívidas e Contratos (Abatimento de Parcelas)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Coloque o valor total da dívida e o total de parcelas estipulado no contrato e vá abatendo a cada pagamento
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-lg">
              {(
                [
                  { id: 'active', label: 'Em Curso' },
                  { id: 'paid_off', label: 'Quitadas' },
                  { id: 'all', label: 'Todas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDebtFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    debtFilter === tab.id
                      ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openNewDebtModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar Dívida
            </button>
          </div>
        </div>

        {debtObligations.length > 0 && (
          <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Dívida Contratada</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(debtTotals.totalContracted, currency)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Valor Já Abatido</span>
              <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(debtTotals.totalAbated, currency)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Falta Abater</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(debtTotals.totalRemaining, currency)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Parcelas do Contrato</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {debtTotals.totalInstallmentsContracted > 0
                  ? `${debtTotals.totalInstallmentsPaid} / ${debtTotals.totalInstallmentsContracted} pagas`
                  : `${debtObligations.length} contrato(s)`}
              </span>
            </div>
          </div>
        )}

        {filteredDebts.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Wallet className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {debtObligations.length === 0
                  ? 'Nenhuma dívida ou contrato registado no plano'
                  : 'Nenhuma dívida corresponde ao filtro selecionado'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Adicione o valor total da dívida e o número de parcelas estipulado no contrato para
                ir abatendo a cada pagamento.
              </p>
            </div>
            {debtObligations.length === 0 && (
              <button
                type="button"
                onClick={openNewDebtModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Registar Primeira Dívida
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredDebts.map((ob) => {
              const contracted = ob.totalAmount > 0 ? ob.totalAmount : ob.remainingAmount;
              const remaining = ob.status === 'paid_off' ? 0 : Math.max(0, ob.remainingAmount);
              const abated = Math.max(0, contracted - remaining);
              const pctByValue =
                contracted > 0 ? Math.min(100, Math.round((abated / contracted) * 100)) : 0;
              const hasInst = ob.totalInstallments > 0;
              const remainingInst = hasInst
                ? Math.max(0, ob.totalInstallments - ob.paidInstallments)
                : 0;
              const isPaidOff = ob.status === 'paid_off';
              const obPayments = paymentsByObligationId[ob.id] ?? [];
              const historyOpen = Boolean(expandedHistoryIds[ob.id]);

              return (
                <div
                  key={ob.id}
                  className="p-5 hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors space-y-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {ob.title}
                        </h4>
                        {isPaidOff && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Quitada
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {CATEGORY_META[ob.category].shortLabel}
                        {ob.provider ? ` · ${ob.provider}` : ''}
                        {ob.startDate && (
                          <>
                            {' · '}
                            Início:{' '}
                            <span className="font-mono tabular-nums">
                              {formatShortDate(ob.startDate)}
                            </span>
                          </>
                        )}
                        {(ob.downPayment ?? 0) > 0 && (
                          <>
                            {' · '}
                            Entrada:{' '}
                            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                              {formatCurrency(ob.downPayment, currency)}
                            </span>
                          </>
                        )}
                        {' · '}
                        Parcela:{' '}
                        <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                          {formatCurrency(ob.installmentAmount, currency)}
                        </span>
                        {!isPaidOff && (
                          <>
                            {' · '}Vence em{' '}
                            <span className="font-mono tabular-nums">
                              {formatShortDate(ob.nextDueDate)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isPaidOff && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPayClick(ob)}
                            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Abater Pagamento
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditObligation(ob)}
                            className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            aria-label={`Editar ${ob.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-400">
                        Progresso do abatimento ({pctByValue}%)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {hasInst
                          ? `${ob.paidInstallments} / ${ob.totalInstallments} parcelas${remainingInst > 0 ? ` · faltam ${remainingInst}` : ' · concluído'}`
                          : `${ob.paidInstallments} pagamento(s) registado(s)`}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isPaidOff
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-teal-700 dark:bg-teal-500'
                        }`}
                        style={{ width: `${isPaidOff ? 100 : pctByValue}%` }}
                      />
                    </div>
                  </div>

                  {/* Contract Figures Strip */}
                  <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        Valor da Dívida
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(contracted, currency)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        Já Abatido
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(abated, currency)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        Saldo Restante
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(remaining, currency)}
                      </span>
                    </div>
                  </div>

                  {/* Per-debt Abatement History Drawer */}
                  {obPayments.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => toggleHistory(ob.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>
                          Histórico de abatimentos ({obPayments.length})
                        </span>
                        {historyOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {historyOpen && (
                        <div className="mt-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                          {obPayments.map((p) => (
                            <div
                              key={p.id}
                              className="px-3.5 py-2 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
                                  {formatShortDate(p.paidDate)}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {' · '}
                                  {p.installmentNumber > 0
                                    ? `Parcela #${p.installmentNumber}`
                                    : 'Amortização extra'}
                                  {p.note ? ` · ${p.note}` : ''}
                                </span>
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                                -{formatCurrency(p.amount, currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4-Column Projection KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Saldo Devedor Total</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(plan.totalDebtBalance, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            Já abatido: {formatCurrency(debtTotals.totalAbated, currency)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Serviços Fixos / Mês</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(plan.activeRecurringTotal, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            Ginásio, telecomunicações e outros
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Previsão de Quitação</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 capitalize">
            {plan.monthsToDebtFree === 0
              ? 'Quitado'
              : plan.monthsToDebtFree === null
                ? '> 10 anos'
                : `${plan.monthsToDebtFree} meses`}
          </p>
          <span className="text-[11px] text-teal-700 dark:text-teal-400 font-medium mt-1 block capitalize">
            {plan.debtFreeLabel}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Poupança em Juros</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1.5">
            {formatCurrency(plan.estimatedInterestSaved, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            Face ao pagamento mínimo
          </span>
        </div>
      </div>

      {/* Controls Panel */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Orçamento Mensal Disponível ({currency})
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="w-full px-3.5 py-2.5 text-base font-mono font-semibold tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono tabular-nums">
              Mínimo obrigatório atual: {formatCurrency(plan.requiredMonthlyMinimum, currency)}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Moeda de Referência
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
            >
              <option value="EUR">Euro (€ EUR)</option>
              <option value="BRL">Real Brasileiro (R$ BRL)</option>
              <option value="USD">Dólar ($ USD)</option>
            </select>
          </div>

          <div className="flex flex-col justify-center">
            {plan.budgetDeficit > 0 ? (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                <span className="font-semibold block">Orçamento insuficiente este mês</span>
                <span className="font-mono tabular-nums">
                  Faltam {formatCurrency(plan.budgetDeficit, currency)} para cobrir todas as parcelas e serviços fixos.
                </span>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300">
                <span className="font-semibold block">Excedente de aceleração disponível</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(plan.surplusAvailable, currency)}/mês direcionados para amortizar dívidas.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Strategy Selector */}
        <div>
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Estratégia de Priorização
          </span>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(Object.keys(STRATEGY_META) as PayoffStrategy[]).map((sKey) => {
              const active = strategy === sKey;
              return (
                <button
                  key={sKey}
                  type="button"
                  onClick={() => setStrategy(sKey)}
                  className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-teal-700 dark:border-teal-500 bg-teal-50/40 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {STRATEGY_META[sKey].label}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {STRATEGY_META[sKey].subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recommended Current Month Allocation */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Distribuição Recomendada para Este Mês
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Ordem sugerida conforme a estratégia {STRATEGY_META[strategy].label}
            </p>
          </div>
          <TrendingDown className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
        </div>

        {plan.currentMonthAllocations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Adicione obrigações ou dívidas ativas para gerar o plano de distribuição mensal.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Compromisso</th>
                  <th className="py-2.5 px-4">Vencimento</th>
                  <th className="py-2.5 px-4 text-right">Base Mensal</th>
                  <th className="py-2.5 px-4 text-right">Reforço Extra</th>
                  <th className="py-2.5 px-4 text-right">Total Sugerido</th>
                  <th className="py-2.5 px-5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {plan.currentMonthAllocations.map((item) => {
                  const sourceOb = obligationById[item.obligationId];
                  return (
                    <tr
                      key={item.obligationId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{item.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {CATEGORY_META[item.category].shortLabel}
                          {sourceOb && sourceOb.totalInstallments > 0 && (
                            <> · {sourceOb.paidInstallments}/{sourceOb.totalInstallments} parcelas</>
                          )}
                          {item.interestRateMonthly > 0 && (
                            <> · {item.interestRateMonthly}% juro/mês</>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatShortDate(item.nextDueDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCurrency(item.minimumPayment, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {item.extraAllocated > 0 ? (
                          <span className="text-teal-700 dark:text-teal-400 font-semibold">
                            +{formatCurrency(item.extraAllocated, currency)}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                        {formatCurrency(item.totalAllocated, currency)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {sourceOb && (
                          <button
                            type="button"
                            onClick={() => onPayClick(sourceOb)}
                            className="px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {sourceOb.kind === 'recurring' ? 'Pagar' : 'Abater'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Month-by-Month Schedule */}
      {plan.schedule.length > 0 && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Cronograma de Amortização (Próximos {plan.schedule.length} meses)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Evolução do saldo devedor consolidado de cartões e financiamentos
            </p>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-5">Mês</th>
                  <th className="py-2.5 px-4 text-right">Amortizado</th>
                  <th className="py-2.5 px-4 text-right">Juros Est.</th>
                  <th className="py-2.5 px-4 text-right">Saldo Restante</th>
                  <th className="py-2.5 px-5">Marcos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {plan.schedule.map((step) => (
                  <tr key={step.monthIndex} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60">
                    <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-slate-100 capitalize">
                      {step.monthIndex}. {step.monthLabel}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCurrency(step.totalPaid, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatCurrency(step.interestPaid, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(step.endingDebtBalance, currency)}
                    </td>
                    <td className="py-2.5 px-5 text-emerald-700 dark:text-emerald-400 font-medium">
                      {step.paidOffTitles.length > 0
                        ? `Quita: ${step.paidOffTitles.join(', ')}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Debt / Contract Modal */}
      {debtModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-debt-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3
                  id="plan-debt-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Adicionar Dívida / Contrato ao Plano
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Indique o valor total da dívida e o total de parcelas estipulado no contrato
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDebtModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateDebtSubmit}
              className="p-6 space-y-4 max-h-[82vh] overflow-y-auto"
            >
              {debtError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                >
                  {debtError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nome da Dívida / Contrato *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
                    value={debtTitle}
                    onChange={(e) => setDebtTitle(e.target.value)}
                    placeholder="Ex.: Crédito Pessoal, Acordo Cartão"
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
                    value={debtProvider}
                    onChange={(e) => setDebtProvider(e.target.value)}
                    placeholder="Ex.: Banco, Cofidis, Cetelem"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor Total da Dívida ({currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={debtTotalAmount}
                    onChange={(e) => handleDebtTotalChange(e.target.value)}
                    placeholder="Ex.: 1080.00"
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor de Entrada ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={debtDownPayment}
                    onChange={(e) => handleDebtDownPaymentChange(e.target.value)}
                    placeholder="Ex.: 180.00"
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Parcelas no Contrato *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={BLUEPRINT_LIMITS.MAX_INSTALLMENTS}
                    required
                    value={debtTotalInstallments}
                    onChange={(e) => handleDebtTotalInstallmentsChange(e.target.value)}
                    placeholder="Ex.: 36"
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor da Parcela ({currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={debtInstallmentAmount}
                    onChange={(e) => handleDebtInstallmentAmountChange(e.target.value)}
                    placeholder="Calculado auto."
                    className={inputMonoClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Parcelas Já Pagas (se aplicável)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={parsedTotalInstallments}
                    value={debtPaidInstallments}
                    onChange={(e) => handleDebtPaidInstallmentsChange(e.target.value)}
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor Já Abatido em Parcelas ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={debtAlreadyPaidAmount}
                    onChange={(e) => {
                      setDebtAlreadyPaidAmount(e.target.value);
                      setPaidAmountManuallyEdited(true);
                    }}
                    className={inputMonoClass}
                  />
                </div>
              </div>

              {parsedTotalDebt > 0 && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Dívida Inicial</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(parsedTotalDebt, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Entrada</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(parsedDownPayment, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Saldo a Abater</span>
                    <span className="font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400">
                      {formatCurrency(previewRemainingDebt, currency)}
                    </span>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-slate-500 dark:text-slate-400 block">Parcelas Restantes</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {Math.max(0, parsedTotalInstallments - parsedPaidInstallments)} de{' '}
                      {parsedTotalInstallments}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Data de Início do Contrato
                  </label>
                  <DateInput
                    value={debtStartDate}
                    onChange={setDebtStartDate}
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Próximo Vencimento *
                  </label>
                  <DateInput
                    required
                    value={debtNextDueDate}
                    onChange={setDebtNextDueDate}
                    className={inputMonoClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Categoria
                  </label>
                  <select
                    value={debtCategory}
                    onChange={(e) => setDebtCategory(e.target.value as ObligationCategory)}
                    className={inputClass}
                  >
                    {(Object.keys(CATEGORY_META) as ObligationCategory[])
                      .filter((c) => enabledCategories.includes(c))
                      .map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_META[c].shortLabel}
                        </option>
                      ))}
                  </select>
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
                    value={debtInterestRate}
                    onChange={(e) => setDebtInterestRate(e.target.value)}
                    className={inputMonoClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Observações do Contrato (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.NOTES_MAX}
                  value={debtNotes}
                  onChange={(e) => setDebtNotes(e.target.value)}
                  placeholder="Número de contrato, IBAN ou condições de amortização..."
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500 resize-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDebtModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={debtSaving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {debtSaving ? 'A guardar...' : 'Adicionar Dívida ao Plano'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
