import { Download, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATEGORY_META,
  type CurrencyCode,
  type ObligationCategory,
  type PaymentRecord,
} from '../types/finance';
import { formatCurrency, formatShortDate } from '../lib/financeUtils';

interface HistoryViewProps {
  payments: PaymentRecord[];
  currency: CurrencyCode;
  onDeletePayment: (paymentId: string) => Promise<void>;
}

export function HistoryView({
  payments,
  currency,
  onDeletePayment,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ObligationCategory>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.obligationTitle.toLowerCase().includes(q) ||
        p.note.toLowerCase().includes(q)
      );
    });
  }, [payments, search, categoryFilter]);

  const totalPaid = useMemo(
    () => filtered.reduce((sum, p) => sum + p.amount, 0),
    [filtered],
  );

  const handleExportCSV = () => {
    const header = ['Data', 'Compromisso', 'Categoria', 'Prestacao', 'Valor', 'Nota'];
    const rows = filtered.map((p) => [
      p.paidDate,
      `"${p.obligationTitle.replace(/"/g, '""')}"`,
      CATEGORY_META[p.category].shortLabel,
      p.installmentNumber > 0 ? String(p.installmentNumber) : 'Amortização',
      p.amount.toFixed(2),
      `"${p.note.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'historico-pagamentos.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeletePayment(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Histórico de Pagamentos
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Registo completo de prestações liquidadas, mensalidades e amortizações
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar CSV
        </button>
      </div>

      {/* Filters & Total Strip */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar compromisso ou nota..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ObligationCategory)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
          >
            <option value="all">Todas as categorias</option>
            {(Object.keys(CATEGORY_META) as ObligationCategory[]).map((k) => (
              <option key={k} value={k}>
                {CATEGORY_META[k].shortLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="text-right">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-2">Total filtrado:</span>
          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(totalPaid, currency)}
          </span>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Sem pagamentos registados
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Quando marcar uma prestação, mensalidade ou amortização como paga, o registo aparecerá aqui.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Data</th>
                  <th className="py-2.5 px-4">Compromisso</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4">Parcela</th>
                  <th className="py-2.5 px-4">Nota</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                  <th className="py-2.5 px-5 text-right">Remover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition-colors">
                    <td className="py-3 px-5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatShortDate(p.paidDate)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {p.obligationTitle}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {CATEGORY_META[p.category].shortLabel}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {p.installmentNumber > 0 ? `#${p.installmentNumber}` : 'Amortização'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                      {p.note || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(p.amount, currency)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        disabled={deletingId === p.id}
                        onClick={() => handleDelete(p.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                        aria-label="Remover registo do histórico"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
