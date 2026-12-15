import { Check, Save, TrendingDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_META,
  STRATEGY_META,
  type CurrencyCode,
  type Obligation,
  type PayoffStrategy,
  type UserPlanSettings,
} from '../types/finance';
import { computePaymentPlan, formatCurrency, formatShortDate } from '../lib/financeUtils';

interface PaymentPlanViewProps {
  obligations: Obligation[];
  settings: UserPlanSettings;
  onSaveSettings: (updates: {
    monthlyBudget: number;
    payoffStrategy: PayoffStrategy;
    defaultAlertDays: number;
    currency: CurrencyCode;
  }) => Promise<void>;
  onPayClick: (ob: Obligation) => void;
}

export function PaymentPlanView({
  obligations,
  settings,
  onSaveSettings,
  onPayClick,
}: PaymentPlanViewProps) {
  const [budgetInput, setBudgetInput] = useState(String(settings.monthlyBudget));
  const [strategy, setStrategy] = useState<PayoffStrategy>(settings.payoffStrategy);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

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

  const obligationById = useMemo(() => {
    const map: Record<string, Obligation> = {};
    for (const o of obligations) map[o.id] = o;
    return map;
  }, [obligations]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Plano de Pagamentos e Quitação
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Defina o orçamento mensal e compare estratégias para liquidar cartões e prestações
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          {saving ? 'A guardar...' : savedNotice ? 'Plano Guardado' : 'Guardar Plano'}
        </button>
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

      {/* 4-Column Projection KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Saldo Devedor Total</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(plan.totalDebtBalance, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            Cartões e financiamentos parcelados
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
            Adicione obrigações ativas para gerar o plano de distribuição mensal.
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
                            Pagar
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
    </div>
  );
}
