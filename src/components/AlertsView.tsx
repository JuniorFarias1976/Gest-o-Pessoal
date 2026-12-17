import { AlertCircle, BellRing, CalendarCheck, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import {
  CATEGORY_META,
  CONTRACT_PERIOD_META,
  KIND_META,
  type CurrencyCode,
  type Obligation,
} from '../types/finance';
import {
  formatCurrency,
  formatShortDate,
  getObligationUrgency,
  getRecurringContractTotal,
} from '../lib/financeUtils';

interface AlertsViewProps {
  obligations: Obligation[];
  currency: CurrencyCode;
  defaultAlertDays: number;
  onUpdateAlertDays: (days: number) => Promise<void>;
  onPayClick: (ob: Obligation) => void;
  onRenewClick?: (ob: Obligation) => void;
}

export function AlertsView({
  obligations,
  currency,
  defaultAlertDays,
  onUpdateAlertDays,
  onPayClick,
  onRenewClick,
}: AlertsViewProps) {
  const [filterMode, setFilterMode] = useState<'urgent' | 'all_upcoming'>('urgent');
  const [savingDays, setSavingDays] = useState(false);

  const active = obligations
    .filter((o) => o.status === 'active')
    .map((o) => ({
      ob: o,
      urgency: getObligationUrgency(o, defaultAlertDays),
    }))
    .sort((a, b) => a.urgency.daysDelta - b.urgency.daysDelta);

  const overdueItems = active.filter((i) => i.urgency.tier === 'overdue');
  const dueSoonItems = active.filter(
    (i) => i.urgency.tier === 'due_today' || i.urgency.tier === 'due_soon',
  );
  const upcomingItems = active.filter((i) => i.urgency.tier === 'on_track');

  const visibleItems =
    filterMode === 'urgent' ? [...overdueItems, ...dueSoonItems] : active;

  const totalUrgentAmount = [...overdueItems, ...dueSoonItems].reduce(
    (acc, i) => acc + i.ob.installmentAmount,
    0,
  );

  const handleThresholdSelect = async (days: number) => {
    setSavingDays(true);
    try {
      await onUpdateAlertDays(days);
    } finally {
      setSavingDays(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Alertas de Vencimento
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Monitorização automática de prestações, faturas de cartões, ginásio e serviços
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 px-2 whitespace-nowrap">
            Antecedência padrão:
          </span>
          {[3, 5, 7, 15].map((days) => (
            <button
              key={days}
              type="button"
              disabled={savingDays}
              onClick={() => handleThresholdSelect(days)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                defaultAlertDays === days
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {days} dias
            </button>
          ))}
        </div>
      </div>

      {/* 3-Column Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-red-700 dark:text-red-400 mb-2">
            <span>Pagamentos em Atraso</span>
            <AlertCircle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {overdueItems.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Total: {formatCurrency(overdueItems.reduce((s, i) => s + i.ob.installmentAmount, 0), currency)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-amber-700 dark:text-amber-400 mb-2">
            <span>Vence Hoje ou em Breve</span>
            <BellRing className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {dueSoonItems.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Total: {formatCurrency(dueSoonItems.reduce((s, i) => s + i.ob.installmentAmount, 0), currency)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
            <span>Compromissos em Dia</span>
            <CalendarCheck className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {upcomingItems.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Urgente imediato: {formatCurrency(totalUrgentAmount, currency)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setFilterMode('urgent')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              filterMode === 'urgent'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Requerem Atenção ({overdueItems.length + dueSoonItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all_upcoming')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              filterMode === 'all_upcoming'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Agenda Completa ({active.length})
          </button>
        </div>
      </div>

      {/* Alerts List */}
      {visibleItems.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Nenhum vencimento urgente neste momento
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Todos os seus compromissos ativos estão fora da janela de alerta ou já foram liquidados.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {visibleItems.map(({ ob, urgency }) => {
            const statusColor =
              urgency.tier === 'overdue'
                ? 'text-red-700 dark:text-red-400'
                : urgency.tier === 'due_today' || urgency.tier === 'due_soon'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400';

            return (
              <div
                key={ob.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {ob.title}
                    </span>
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${statusColor}`}>
                      {urgency.tier === 'overdue' ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : urgency.tier === 'due_today' || urgency.tier === 'due_soon' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {urgency.label}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span>{CATEGORY_META[ob.category].shortLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{KIND_META[ob.kind].label}</span>
                    {ob.provider && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{ob.provider}</span>
                      </>
                    )}
                    {ob.kind === 'recurring' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Contrato {CONTRACT_PERIOD_META[ob.contractPeriod ?? 'monthly'].shortLabel}
                        </span>
                        {ob.contractEndDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Até {formatShortDate(ob.contractEndDate)}
                            </span>
                          </>
                        )}
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Vence em {formatShortDate(ob.nextDueDate)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 flex-wrap">
                  <div className="text-left sm:text-right mr-2">
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(ob.installmentAmount, currency)}
                    </div>
                    {ob.kind === 'recurring' ? (
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Total contrato: {formatCurrency(getRecurringContractTotal(ob), currency)}
                      </div>
                    ) : (
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Restam {formatCurrency(ob.remainingAmount, currency)}
                      </div>
                    )}
                  </div>
                  {ob.kind === 'recurring' && onRenewClick && (
                    <button
                      type="button"
                      onClick={() => onRenewClick(ob)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Renovar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onPayClick(ob)}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Registar Pagamento
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
