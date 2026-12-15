import { TrendingDown } from 'lucide-react';
import type { CurrencyCode, Obligation } from '../types/finance';
import { formatCurrency, type PaymentPlanSimulation } from '../lib/financeUtils';

interface ExecutiveCashflowChartProps {
  obligations: Obligation[];
  plan: PaymentPlanSimulation;
  currency: CurrencyCode;
  yearFilter?: string;
}

export function ExecutiveCashflowChart({
  obligations,
  plan,
  currency,
  yearFilter = 'all',
}: ExecutiveCashflowChartProps) {
  const activeObligations = obligations.filter((o) => o.status === 'active');
  if (activeObligations.length === 0) return null;

  const now = new Date();
  const currentYear = now.getFullYear();
  const parsedYear = yearFilter !== 'all' ? Number(yearFilter) : currentYear;
  if (yearFilter !== 'all' && Number.isFinite(parsedYear) && parsedYear < currentYear) {
    return null;
  }

  const isFutureYear = yearFilter !== 'all' && Number.isFinite(parsedYear) && parsedYear > currentYear;
  const monthOffset = isFutureYear
    ? (parsedYear - currentYear) * 12 - now.getMonth()
    : 0;
  const recurringMonthly = plan.activeRecurringTotal;

  const months = Array.from({ length: 6 }, (_, idx) => {
    const scheduleIdx = monthOffset + idx;
    const step = plan.schedule[scheduleIdx];
    const dt = isFutureYear
      ? new Date(parsedYear, idx, 1)
      : new Date(now.getFullYear(), now.getMonth() + idx, 1);
    const label = new Intl.DateTimeFormat('pt-PT', {
      month: 'short',
    })
      .format(dt)
      .replace('.', '');
    const debtPayment = step ? step.totalPaid : 0;
    const interest = step ? step.interestPaid : 0;
    const principal = step ? step.principalPaid : 0;
    const totalOutflow = recurringMonthly + debtPayment;

    return {
      index: idx,
      label,
      recurring: recurringMonthly,
      principal,
      interest,
      totalOutflow,
      endingDebt: step ? step.endingDebtBalance : 0,
    };
  });

  const maxOutflow = Math.max(1, ...months.map((m) => m.totalOutflow), plan.monthlyBudget);

  return (
    <section
      aria-label="Projeção de Fluxo de Pagamentos a 6 Meses"
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 dark:tracking-[0.01em]">
            Projeção Executiva de Fluxo Mensal ({isFutureYear ? `${parsedYear} · 6 Meses` : '6 Meses'})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Amortização de capital, juros estimados e mensalidades fixas face ao orçamento definido
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 dark:bg-teal-500 inline-block" />
            Capital Amortizado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 dark:bg-amber-400 inline-block" />
            Juros Est.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 dark:bg-slate-600 inline-block" />
            Serviços Fixos
          </span>
          <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 font-mono tabular-nums">
            <TrendingDown className="w-3.5 h-3.5" />
            Orçamento: {formatCurrency(plan.monthlyBudget, currency)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-6 gap-3 items-end pt-2">
        {months.map((m) => {
          const totalHeightPct = Math.max(8, Math.round((m.totalOutflow / maxOutflow) * 100));
          const recurringShare = m.totalOutflow > 0 ? (m.recurring / m.totalOutflow) * 100 : 0;
          const interestShare = m.totalOutflow > 0 ? (m.interest / m.totalOutflow) * 100 : 0;
          const principalShare = Math.max(0, 100 - recurringShare - interestShare);

          return (
            <div key={m.index} className="flex flex-col items-center gap-2 min-w-0">
              <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 truncate max-w-full">
                {formatCurrency(m.totalOutflow, currency)}
              </span>

              <div className="w-full h-32 bg-slate-100 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-lg p-1.5 flex items-end justify-center relative">
                {plan.monthlyBudget > 0 && plan.monthlyBudget <= maxOutflow && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 border-t border-dashed border-teal-600/50 dark:border-teal-400/40 pointer-events-none"
                    style={{ bottom: `${Math.round((plan.monthlyBudget / maxOutflow) * 100)}%` }}
                  />
                )}
                <div
                  className="w-full max-w-[44px] rounded-md overflow-hidden flex flex-col-reverse transition-all duration-300"
                  style={{ height: `${totalHeightPct}%` }}
                  title={`${m.label}: Total ${formatCurrency(m.totalOutflow, currency)} · Dívida restante ${formatCurrency(m.endingDebt, currency)}`}
                >
                  {principalShare > 0 && (
                    <div
                      className="w-full bg-teal-600 dark:bg-teal-500"
                      style={{ height: `${principalShare}%` }}
                    />
                  )}
                  {interestShare > 0 && (
                    <div
                      className="w-full bg-amber-500 dark:bg-amber-400"
                      style={{ height: `${interestShare}%` }}
                    />
                  )}
                  {recurringShare > 0 && (
                    <div
                      className="w-full bg-slate-400 dark:bg-slate-600"
                      style={{ height: `${recurringShare}%` }}
                    />
                  )}
                </div>
              </div>

              <div className="text-center">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 uppercase block">
                  {m.label}
                </span>
                <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 block">
                  Saldo {formatCurrency(m.endingDebt, currency)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
