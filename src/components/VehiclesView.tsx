import {
  CalendarClock,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Fuel,
  Milestone,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { VehicleDraftInput, VehicleExpenseDraftInput } from '../lib/apiClient';
import { formatCurrency, formatShortDate, getTodayISO } from '../lib/financeUtils';
import {
  VEHICLE_CATEGORY_META,
  type CurrencyCode,
  type Vehicle,
  type VehicleExpense,
  type VehicleExpenseCategory,
} from '../types/finance';

interface VehiclesViewProps {
  vehicles: Vehicle[];
  expenses: VehicleExpense[];
  currency: CurrencyCode;
  loading: boolean;
  onCreateVehicle: (draft: VehicleDraftInput) => Promise<void>;
  onUpdateVehicle: (id: string, draft: VehicleDraftInput) => Promise<void>;
  onDeleteVehicle: (id: string) => Promise<void>;
  onCreateExpense: (draft: VehicleExpenseDraftInput) => Promise<void>;
  onUpdateExpense: (id: string, draft: VehicleExpenseDraftInput) => Promise<void>;
  onToggleExpensePaid: (id: string, isPaid: boolean) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
}

const VEHICLE_CATEGORIES: VehicleExpenseCategory[] = [
  'iuc',
  'inspection',
  'insurance',
  'installment',
  'workshop',
  'fuel',
  'tolls',
  'other',
];

function VehicleCategoryIcon({ category }: { category: VehicleExpenseCategory }) {
  const cls = 'w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0';
  switch (category) {
    case 'iuc':
      return <FileText className={cls} />;
    case 'inspection':
      return <ClipboardCheck className={cls} />;
    case 'insurance':
      return <ShieldCheck className={cls} />;
    case 'installment':
      return <CalendarClock className={cls} />;
    case 'workshop':
      return <Wrench className={cls} />;
    case 'fuel':
      return <Fuel className={cls} />;
    case 'tolls':
      return <Milestone className={cls} />;
    default:
      return <Wallet className={cls} />;
  }
}

export function VehiclesView({
  vehicles,
  expenses,
  currency,
  loading,
  onCreateVehicle,
  onUpdateVehicle,
  onDeleteVehicle,
  onCreateExpense,
  onUpdateExpense,
  onToggleExpensePaid,
  onDeleteExpense,
}: VehiclesViewProps) {
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VehicleExpenseCategory>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [paidFilter, setPaidFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Confirmations
  const [confirmDeleteVehicleId, setConfirmDeleteVehicleId] = useState<string | null>(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Vehicle Modal State
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vName, setVName] = useState('');
  const [vPlate, setVPlate] = useState('');
  const [vYear, setVYear] = useState('');
  const [vNotes, setVNotes] = useState('');
  const [vError, setVError] = useState<string | null>(null);
  const [vSaving, setVSaving] = useState(false);

  // Expense Modal State
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<VehicleExpense | null>(null);
  const [eVehicleId, setEVehicleId] = useState('');
  const [eCategory, setECategory] = useState<VehicleExpenseCategory>('fuel');
  const [eTitle, setETitle] = useState('');
  const [eProvider, setEProvider] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState(getTodayISO());
  const [eDueDate, setEDueDate] = useState('');
  const [eIsPaid, setEIsPaid] = useState(true);
  const [eOdometerKm, setEOdometerKm] = useState('');
  const [eNotes, setENotes] = useState('');
  const [eError, setEError] = useState<string | null>(null);
  const [eSaving, setESaving] = useState(false);

  const vehicleById = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const v of vehicles) {
      map.set(v.id, v);
    }
    return map;
  }, [vehicles]);

  const effectiveSelectedVehicleId =
    selectedVehicleId !== 'all' && !vehicleById.has(selectedVehicleId) ? 'all' : selectedVehicleId;

  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    for (const exp of expenses) {
      if (exp.date && exp.date.length >= 4) {
        years.add(exp.date.slice(0, 4));
      }
      if (exp.dueDate && exp.dueDate.length >= 4) {
        years.add(exp.dueDate.slice(0, 4));
      }
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [expenses]);

  const vehicleScopedExpenses = useMemo(() => {
    return expenses.filter((exp) => {
      if (effectiveSelectedVehicleId !== 'all' && exp.vehicleId !== effectiveSelectedVehicleId) {
        return false;
      }
      if (yearFilter !== 'all') {
        const matchesDate = exp.date.startsWith(yearFilter);
        const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
        if (!matchesDate && !matchesDue) return false;
      }
      return true;
    });
  }, [expenses, effectiveSelectedVehicleId, yearFilter]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicleScopedExpenses.filter((exp) => {
      if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false;
      if (paidFilter === 'paid' && !exp.isPaid) return false;
      if (paidFilter === 'pending' && exp.isPaid) return false;
      if (!q) return true;
      const veh = vehicleById.get(exp.vehicleId);
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.provider.toLowerCase().includes(q) ||
        exp.notes.toLowerCase().includes(q) ||
        (veh?.name.toLowerCase().includes(q) ?? false) ||
        (veh?.plate.toLowerCase().includes(q) ?? false)
      );
    });
  }, [vehicleScopedExpenses, categoryFilter, paidFilter, searchQuery, vehicleById]);

  const summary = useMemo(() => {
    let totalAll = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let pendingCount = 0;
    let fuelAndTolls = 0;
    let ownershipAndMaintenance = 0;

    const byCategory: Record<VehicleExpenseCategory, number> = {
      iuc: 0,
      inspection: 0,
      insurance: 0,
      installment: 0,
      workshop: 0,
      fuel: 0,
      tolls: 0,
      other: 0,
    };

    for (const exp of vehicleScopedExpenses) {
      totalAll += exp.amount;
      byCategory[exp.category] += exp.amount;
      if (exp.isPaid) {
        totalPaid += exp.amount;
      } else {
        totalPending += exp.amount;
        pendingCount += 1;
      }
      if (exp.category === 'fuel' || exp.category === 'tolls') {
        fuelAndTolls += exp.amount;
      } else if (
        exp.category === 'iuc' ||
        exp.category === 'inspection' ||
        exp.category === 'insurance' ||
        exp.category === 'workshop'
      ) {
        ownershipAndMaintenance += exp.amount;
      }
    }

    return {
      totalAll,
      totalPaid,
      totalPending,
      pendingCount,
      fuelAndTolls,
      ownershipAndMaintenance,
      byCategory,
    };
  }, [vehicleScopedExpenses]);

  const totalsByVehicle = useMemo(() => {
    const map = new Map<string, { total: number; pending: number; count: number }>();
    for (const exp of expenses) {
      if (yearFilter !== 'all') {
        const matchesDate = exp.date.startsWith(yearFilter);
        const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
        if (!matchesDate && !matchesDue) continue;
      }
      const cur = map.get(exp.vehicleId) ?? { total: 0, pending: 0, count: 0 };
      cur.total += exp.amount;
      if (!exp.isPaid) cur.pending += exp.amount;
      cur.count += 1;
      map.set(exp.vehicleId, cur);
    }
    return map;
  }, [expenses, yearFilter]);

  const openNewVehicleModal = () => {
    setEditingVehicle(null);
    setVName('');
    setVPlate('');
    setVYear(String(new Date().getFullYear()));
    setVNotes('');
    setVError(null);
    setVehicleModalOpen(true);
  };

  const openEditVehicleModal = (v: Vehicle) => {
    setEditingVehicle(v);
    setVName(v.name);
    setVPlate(v.plate);
    setVYear(v.year > 0 ? String(v.year) : '');
    setVNotes(v.notes);
    setVError(null);
    setVehicleModalOpen(true);
  };

  const handleSubmitVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setVError(null);
    if (!vName.trim()) {
      setVError('Indique a marca e modelo do veículo.');
      return;
    }
    const parsedYear = Number(vYear);
    const draft: VehicleDraftInput = {
      name: vName.trim(),
      plate: vPlate.trim().toUpperCase(),
      year: Number.isFinite(parsedYear) && parsedYear >= 1950 && parsedYear <= 2100 ? parsedYear : 0,
      notes: vNotes.trim(),
    };
    setVSaving(true);
    try {
      if (editingVehicle) {
        await onUpdateVehicle(editingVehicle.id, draft);
      } else {
        await onCreateVehicle(draft);
      }
      setVehicleModalOpen(false);
      setEditingVehicle(null);
    } catch (err) {
      setVError(err instanceof Error ? err.message : 'Erro ao guardar veículo.');
    } finally {
      setVSaving(false);
    }
  };

  const openNewExpenseModal = (presetCategory?: VehicleExpenseCategory) => {
    if (vehicles.length === 0) {
      openNewVehicleModal();
      return;
    }
    const defaultVehId =
      effectiveSelectedVehicleId !== 'all' ? effectiveSelectedVehicleId : vehicles[0].id;
    setEditingExpense(null);
    setEVehicleId(defaultVehId);
    setECategory(presetCategory ?? (categoryFilter !== 'all' ? categoryFilter : 'fuel'));
    setETitle('');
    setEProvider('');
    setEAmount('');
    setEDate(getTodayISO());
    setEDueDate('');
    setEIsPaid(true);
    setEOdometerKm('');
    setENotes('');
    setEError(null);
    setExpenseModalOpen(true);
  };

  const openEditExpenseModal = (exp: VehicleExpense) => {
    setEditingExpense(exp);
    setEVehicleId(exp.vehicleId);
    setECategory(exp.category);
    setETitle(exp.title);
    setEProvider(exp.provider);
    setEAmount(String(exp.amount));
    setEDate(exp.date);
    setEDueDate(exp.dueDate || '');
    setEIsPaid(exp.isPaid);
    setEOdometerKm(exp.odometerKm > 0 ? String(exp.odometerKm) : '');
    setENotes(exp.notes);
    setEError(null);
    setExpenseModalOpen(true);
  };

  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    setEError(null);
    if (!eVehicleId) {
      setEError('Selecione o veículo.');
      return;
    }
    if (!eTitle.trim()) {
      setEError('Indique a descrição do gasto.');
      return;
    }
    const parsedAmount = Number(eAmount.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setEError('Indique um valor válido superior a zero.');
      return;
    }
    const parsedKm = Number(eOdometerKm);
    const draft: VehicleExpenseDraftInput = {
      vehicleId: eVehicleId,
      category: eCategory,
      title: eTitle.trim(),
      provider: eProvider.trim(),
      amount: parsedAmount,
      date: eDate || getTodayISO(),
      dueDate: eDueDate || '',
      isPaid: eIsPaid,
      odometerKm: Number.isFinite(parsedKm) && parsedKm > 0 ? Math.round(parsedKm) : 0,
      notes: eNotes.trim(),
    };
    setESaving(true);
    try {
      if (editingExpense) {
        await onUpdateExpense(editingExpense.id, draft);
      } else {
        await onCreateExpense(draft);
      }
      setExpenseModalOpen(false);
      setEditingExpense(null);
    } catch (err) {
      setEError(err instanceof Error ? err.message : 'Erro ao guardar gasto.');
    } finally {
      setESaving(false);
    }
  };

  const handleTogglePaid = async (exp: VehicleExpense) => {
    setTogglingId(exp.id);
    try {
      await onToggleExpensePaid(exp.id, !exp.isPaid);
    } finally {
      setTogglingId(null);
    }
  };

  const handleExportCSV = () => {
    const header = [
      'Data',
      'Veículo',
      'Matrícula',
      'Categoria',
      'Descrição',
      'Entidade',
      'Estado',
      'Vencimento',
      'Km',
      'Valor',
      'Notas',
    ];
    const safeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = filteredExpenses.map((exp) => {
      const veh = vehicleById.get(exp.vehicleId);
      return [
        exp.date,
        safeCell(veh?.name ?? 'Veículo'),
        safeCell(veh?.plate ?? ''),
        safeCell(VEHICLE_CATEGORY_META[exp.category].shortLabel),
        safeCell(exp.title),
        safeCell(exp.provider),
        exp.isPaid ? 'Pago' : 'Pendente',
        exp.dueDate || '',
        exp.odometerKm > 0 ? String(exp.odometerKm) : '',
        exp.amount.toFixed(2),
        safeCell(exp.notes),
      ];
    });
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'gastos-veiculos.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, exp) => sum + exp.amount, 0),
    [filteredExpenses],
  );

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Gestão de Veículos
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Controle IUC, Inspeção Periódica, Seguros, Prestações, Oficinas, Combustíveis e
            Portagens por viatura
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredExpenses.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={openNewVehicleModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Car className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Novo Veículo
          </button>

          <button
            type="button"
            onClick={() => openNewExpenseModal()}
            disabled={vehicles.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Registar Gasto
          </button>
        </div>
      </div>

      {/* Vehicle Selector Cards */}
      {vehicles.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSelectedVehicleId('all')}
            className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
              effectiveSelectedVehicleId === 'all'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600/15 dark:text-slate-100 dark:border-teal-500/50'
                : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold ${
                  effectiveSelectedVehicleId === 'all'
                    ? 'text-teal-300 dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Frota Completa
              </span>
              <Car className="w-4 h-4 opacity-70" />
            </div>
            <p className="text-base font-bold mt-1">
              Todos os Veículos ({vehicles.length})
            </p>
            <p
              className={`text-xs font-mono tabular-nums mt-1.5 ${
                effectiveSelectedVehicleId === 'all'
                  ? 'text-slate-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {formatCurrency(
                Array.from(totalsByVehicle.values()).reduce((s, x) => s + x.total, 0),
                currency,
              )}
            </p>
          </button>

          {vehicles.map((v) => {
            const isSelected = effectiveSelectedVehicleId === v.id;
            const stats = totalsByVehicle.get(v.id) ?? { total: 0, pending: 0, count: 0 };
            return (
              <div
                key={v.id}
                className={`rounded-xl border p-4 transition-colors flex flex-col justify-between ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600/15 dark:text-slate-100 dark:border-teal-500/50'
                    : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedVehicleId(v.id)}
                  className="text-left w-full cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-mono tabular-nums font-semibold ${
                        isSelected
                          ? 'text-teal-300 dark:text-teal-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {v.plate || 'Sem matrícula'}
                      {v.year > 0 ? ` · ${v.year}` : ''}
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {stats.count} {stats.count === 1 ? 'registo' : 'registos'}
                    </span>
                  </div>
                  <p className="text-sm font-bold mt-1 truncate">{v.name}</p>
                  <p
                    className={`text-xs font-mono tabular-nums mt-1.5 ${
                      isSelected ? 'text-slate-200' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {formatCurrency(stats.total, currency)}
                  </p>
                </button>

                <div
                  className={`mt-3 pt-2.5 border-t flex items-center justify-end gap-1.5 ${
                    isSelected
                      ? 'border-slate-700 dark:border-teal-500/30'
                      : 'border-slate-100 dark:border-slate-800'
                  }`}
                >
                  {confirmDeleteVehicleId === v.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteVehicle(v.id);
                          setConfirmDeleteVehicleId(null);
                        }}
                        className="px-2 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteVehicleId(null)}
                        className={`px-2 py-1 text-[11px] rounded cursor-pointer ${
                          isSelected
                            ? 'text-slate-300 hover:text-white'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditVehicleModal(v)}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          isSelected
                            ? 'text-slate-300 hover:text-white hover:bg-slate-800'
                            : 'text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                        aria-label={`Editar ${v.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteVehicleId(v.id)}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          isSelected
                            ? 'text-slate-300 hover:text-red-300 hover:bg-slate-800'
                            : 'text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                        }`}
                        aria-label={`Eliminar ${v.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total de Gastos
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.totalAll, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            Pagos: {formatCurrency(summary.totalPaid, currency)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pendentes / A Liquidar
          </span>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              summary.pendingCount > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatCurrency(summary.totalPending, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            {summary.pendingCount === 0
              ? 'Tudo regularizado'
              : `${summary.pendingCount} ${summary.pendingCount === 1 ? 'gasto pendente' : 'gastos pendentes'}`}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Combustíveis e Portagens
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.fuelAndTolls, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            Abastecimentos e Via Verde
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Impostos, Seguros e Oficinas
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.ownershipAndMaintenance, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            Prestações: {formatCurrency(summary.byCategory.installment, currency)}
          </span>
        </div>
      </div>

      {/* Category Distribution Bar */}
      {summary.totalAll > 0 && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Distribuição por Tipo de Gasto
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {yearFilter === 'all' ? 'Todos os anos' : `Ano ${yearFilter}`}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {VEHICLE_CATEGORIES.map((cat) => {
              const amount = summary.byCategory[cat];
              const pct = summary.totalAll > 0 ? Math.round((amount / summary.totalAll) * 100) : 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter((prev) => (prev === cat ? 'all' : cat))}
                  className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    categoryFilter === cat
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                      : 'border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <VehicleCategoryIcon category={cat} />
                    <span className="truncate">{VEHICLE_CATEGORY_META[cat].shortLabel}</span>
                  </div>
                  <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                    {formatCurrency(amount, currency)}
                  </p>
                  <div className="mt-1.5 h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 dark:bg-teal-500 rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                categoryFilter === 'all'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Todas
            </button>
            {VEHICLE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {VEHICLE_CATEGORY_META[cat].shortLabel}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar gasto ou oficina..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500 w-52"
              />
            </div>

            <select
              aria-label="Filtrar gastos por ano"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
            >
              <option value="all">Todos os anos</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar gastos por estado de pagamento"
              value={paidFilter}
              onChange={(e) => setPaidFilter(e.target.value as 'all' | 'paid' | 'pending')}
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
            >
              <option value="all">Todos os estados</option>
              <option value="paid">Pagos</option>
              <option value="pending">Pendentes</option>
            </select>
          </div>
        </div>
      </div>

      {/* Empty States or Table */}
      {loading ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          {[1, 2, 3].map((row) => (
            <div key={row} className="p-5 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-1/2" />
              </div>
              <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-24" />
            </div>
          ))}
        </div>
      ) : vehicles.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center mx-auto mb-4">
            <Car className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Adicione o seu primeiro veículo
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
            Registe a sua viatura para acompanhar IUC, Inspeção Periódica, Seguros, Prestações da
            compra, Oficinas, Combustíveis e Portagens num único local.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={openNewVehicleModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Adicionar Primeiro Veículo
            </button>
          </div>
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {vehicleScopedExpenses.length === 0
              ? 'Ainda não existem gastos registados'
              : 'Nenhum gasto corresponde aos filtros selecionados'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Registe abastecimentos, IUC, inspeção, seguros, prestações, oficina ou portagens para
            acompanhar os custos reais do veículo.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openNewExpenseModal()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registar Gasto
            </button>
            {(categoryFilter !== 'all' ||
              paidFilter !== 'all' ||
              yearFilter !== 'all' ||
              searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setPaidFilter('all');
                  setYearFilter('all');
                  setSearchQuery('');
                }}
                className="px-3 py-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {filteredExpenses.length}{' '}
              {filteredExpenses.length === 1 ? 'registo exibido' : 'registos exibidos'}
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              Total filtrado: {formatCurrency(filteredTotal, currency)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Data</th>
                  <th className="py-2.5 px-4">Veículo</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4">Descrição / Entidade</th>
                  <th className="py-2.5 px-4">Estado</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                  <th className="py-2.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredExpenses.map((exp) => {
                  const veh = vehicleById.get(exp.vehicleId);
                  return (
                    <tr
                      key={exp.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition-colors"
                    >
                      <td className="py-3.5 px-5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{formatShortDate(exp.date)}</div>
                        {exp.dueDate && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Venc: {formatShortDate(exp.dueDate)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {veh?.name ?? 'Veículo'}
                        </div>
                        {veh?.plate && (
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {veh.plate}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                          <VehicleCategoryIcon category={exp.category} />
                          <span>{VEHICLE_CATEGORY_META[exp.category].shortLabel}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                          {exp.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                          {exp.provider && <span>{exp.provider}</span>}
                          {exp.odometerKm > 0 && (
                            <>
                              {exp.provider && <span aria-hidden="true">·</span>}
                              <span className="font-mono tabular-nums">
                                {exp.odometerKm.toLocaleString('pt-PT')} km
                              </span>
                            </>
                          )}
                          {exp.notes && (
                            <>
                              {(exp.provider || exp.odometerKm > 0) && (
                                <span aria-hidden="true">·</span>
                              )}
                              <span className="truncate max-w-[200px]">{exp.notes}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={togglingId === exp.id}
                          onClick={() => void handleTogglePaid(exp)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60 ${
                            exp.isPaid
                              ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                              : 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                          }`}
                          title="Clique para alternar entre Pago e Pendente"
                        >
                          {exp.isPaid ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Pago
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              Pendente
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(exp.amount, currency)}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {confirmDeleteExpenseId === exp.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteExpense(exp.id);
                                setConfirmDeleteExpenseId(null);
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExpenseId(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditExpenseModal(exp)}
                              className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                              aria-label={`Editar ${exp.title}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExpenseId(exp.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors cursor-pointer"
                              aria-label={`Eliminar ${exp.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vehicle Modal */}
      {vehicleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vehicle-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="vehicle-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {editingVehicle ? 'Editar Veículo' : 'Novo Veículo'}
              </h2>
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitVehicle} className="p-6 space-y-4">
              {vError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                >
                  {vError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Marca e Modelo *
                </label>
                <input
                  type="text"
                  required
                  value={vName}
                  onChange={(e) => setVName(e.target.value)}
                  placeholder="Ex.: Peugeot 3008 Allure"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Matrícula
                  </label>
                  <input
                    type="text"
                    value={vPlate}
                    onChange={(e) => setVPlate(e.target.value.toUpperCase())}
                    placeholder="AA-00-BB"
                    className="w-full px-3.5 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Ano
                  </label>
                  <input
                    type="number"
                    min={1950}
                    max={2100}
                    value={vYear}
                    onChange={(e) => setVYear(e.target.value)}
                    placeholder="2022"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Notas
                </label>
                <input
                  type="text"
                  value={vNotes}
                  onChange={(e) => setVNotes(e.target.value)}
                  placeholder="Ex.: Mês da inspeção, nº apólice ou observações"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setVehicleModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={vSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {vSaving ? 'A guardar...' : editingVehicle ? 'Guardar Alterações' : 'Adicionar Veículo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Vehicle Expense Modal */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vexp-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg overflow-hidden my-4">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="vexp-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {editingExpense ? 'Editar Gasto do Veículo' : 'Registar Gasto do Veículo'}
              </h2>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitExpense} className="p-6 space-y-4">
              {eError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                >
                  {eError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Veículo *
                  </label>
                  <select
                    required
                    value={eVehicleId}
                    onChange={(e) => setEVehicleId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  >
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} {v.plate ? `(${v.plate})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Tipo de Gasto *
                  </label>
                  <select
                    value={eCategory}
                    onChange={(e) => setECategory(e.target.value as VehicleExpenseCategory)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  >
                    {VEHICLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {VEHICLE_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Descrição *
                </label>
                <input
                  type="text"
                  required
                  value={eTitle}
                  onChange={(e) => setETitle(e.target.value)}
                  placeholder="Ex.: IUC Anual 2026 / Revisão 60.000 km / Gasóleo"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Entidade / Oficina / Posto
                  </label>
                  <input
                    type="text"
                    value={eProvider}
                    onChange={(e) => setEProvider(e.target.value)}
                    placeholder="Ex.: Finanças / Norauto / Galp / Via Verde"
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor ({currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={eAmount}
                    onChange={(e) => setEAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Data do Gasto *
                  </label>
                  <input
                    type="date"
                    required
                    value={eDate}
                    onChange={(e) => setEDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Vencimento (opcional)
                  </label>
                  <input
                    type="date"
                    value={eDueDate}
                    onChange={(e) => setEDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Quilometragem (km)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={eOdometerKm}
                    onChange={(e) => setEOdometerKm(e.target.value)}
                    placeholder="Ex.: 84500"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Notas
                </label>
                <input
                  type="text"
                  value={eNotes}
                  onChange={(e) => setENotes(e.target.value)}
                  placeholder="Detalhes adicionais, nº fatura, litros, etc."
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={eIsPaid}
                  onChange={(e) => setEIsPaid(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-teal-700 focus:ring-teal-600"
                />
                Gasto já pago / liquidado (desmarque se estiver pendente ou agendado)
              </label>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={eSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {eSaving
                    ? 'A guardar...'
                    : editingExpense
                      ? 'Guardar Alterações'
                      : 'Registar Gasto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
