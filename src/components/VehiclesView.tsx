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
  RotateCcw,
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
  onPayInstallment: (
    id: string,
    options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
  ) => Promise<void>;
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

function getExpenseMetrics(exp: VehicleExpense) {
  const totalInstallments = exp.category === 'installment' ? exp.totalInstallments || 0 : 0;
  const downPayment = exp.category === 'installment' ? exp.downPayment || 0 : 0;
  const paidInstallments = exp.category === 'installment' ? exp.paidInstallments || 0 : 0;

  if (exp.category === 'installment' && totalInstallments > 0) {
    const clampedPaid = Math.min(totalInstallments, Math.max(0, paidInstallments));
    const remainingCount = Math.max(0, totalInstallments - clampedPaid);
    const paidAmount = downPayment + clampedPaid * exp.amount;
    const pendingAmount = remainingCount * exp.amount;
    const totalAmount = paidAmount + pendingAmount;
    const progressPct = Math.round((clampedPaid / totalInstallments) * 100);
    return {
      isPlan: true,
      downPayment,
      totalInstallments,
      paidInstallments: clampedPaid,
      remainingCount,
      paidAmount,
      pendingAmount,
      totalAmount,
      progressPct,
    };
  }

  return {
    isPlan: false,
    downPayment: 0,
    totalInstallments: 0,
    paidInstallments: 0,
    remainingCount: 0,
    paidAmount: exp.isPaid ? exp.amount : 0,
    pendingAmount: exp.isPaid ? 0 : exp.amount,
    totalAmount: exp.amount,
    progressPct: exp.isPaid ? 100 : 0,
  };
}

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
  onPayInstallment,
  onDeleteExpense,
}: VehiclesViewProps) {
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VehicleExpenseCategory>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [paidFilter, setPaidFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Confirmations & Busy states
  const [confirmDeleteVehicleId, setConfirmDeleteVehicleId] = useState<string | null>(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);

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
  const [eDownPayment, setEDownPayment] = useState('');
  const [eTotalInstallments, setETotalInstallments] = useState('');
  const [ePaidInstallments, setEPaidInstallments] = useState('0');
  const [eNotes, setENotes] = useState('');
  const [eError, setEError] = useState<string | null>(null);
  const [eSaving, setESaving] = useState(false);

  // Pay/Abate Installment Modal State
  const [abatingExpense, setAbatingExpense] = useState<VehicleExpense | null>(null);
  const [abateCount, setAbateCount] = useState('1');
  const [abateAdvanceDue, setAbateAdvanceDue] = useState(true);
  const [abateSaving, setAbateSaving] = useState(false);
  const [abateError, setAbateError] = useState<string | null>(null);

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

  const installmentPlans = useMemo(() => {
    return vehicleScopedExpenses.filter(
      (exp) => exp.category === 'installment' && (exp.totalInstallments || 0) > 0,
    );
  }, [vehicleScopedExpenses]);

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
      const m = getExpenseMetrics(exp);
      totalAll += m.totalAmount;
      totalPaid += m.paidAmount;
      totalPending += m.pendingAmount;
      byCategory[exp.category] += m.totalAmount;
      if (!exp.isPaid) {
        pendingCount += 1;
      }
      if (exp.category === 'fuel' || exp.category === 'tolls') {
        fuelAndTolls += m.totalAmount;
      } else if (
        exp.category === 'iuc' ||
        exp.category === 'inspection' ||
        exp.category === 'insurance' ||
        exp.category === 'workshop'
      ) {
        ownershipAndMaintenance += m.totalAmount;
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
      const m = getExpenseMetrics(exp);
      const cur = map.get(exp.vehicleId) ?? { total: 0, pending: 0, count: 0 };
      cur.total += m.totalAmount;
      cur.pending += m.pendingAmount;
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
    const cat = presetCategory ?? (categoryFilter !== 'all' ? categoryFilter : 'fuel');
    setEditingExpense(null);
    setEVehicleId(defaultVehId);
    setECategory(cat);
    setETitle('');
    setEProvider('');
    setEAmount('');
    setEDate(getTodayISO());
    setEDueDate('');
    setEIsPaid(cat !== 'installment');
    setEOdometerKm('');
    setEDownPayment('');
    setETotalInstallments(cat === 'installment' ? '60' : '');
    setEPaidInstallments('0');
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
    setEDownPayment(exp.downPayment > 0 ? String(exp.downPayment) : '');
    setETotalInstallments(exp.totalInstallments > 0 ? String(exp.totalInstallments) : '');
    setEPaidInstallments(String(exp.paidInstallments || 0));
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

    const isInstallment = eCategory === 'installment';
    const parsedDown = isInstallment ? Number((eDownPayment || '0').replace(',', '.')) : 0;
    const parsedTotalInst = isInstallment ? Math.round(Number(eTotalInstallments || '0')) : 0;
    const parsedPaidInst = isInstallment ? Math.round(Number(ePaidInstallments || '0')) : 0;

    if (isInstallment && (!Number.isFinite(parsedDown) || parsedDown < 0)) {
      setEError('Indique um valor de entrada válido (0 ou superior).');
      return;
    }
    if (isInstallment && parsedTotalInst > 0 && parsedPaidInst > parsedTotalInst) {
      setEError('As prestações já pagas não podem ultrapassar o total contratado.');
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
      isPaid:
        isInstallment && parsedTotalInst > 0
          ? parsedPaidInst >= parsedTotalInst
          : eIsPaid,
      odometerKm: Number.isFinite(parsedKm) && parsedKm > 0 ? Math.round(parsedKm) : 0,
      downPayment: isInstallment && Number.isFinite(parsedDown) && parsedDown > 0 ? parsedDown : 0,
      totalInstallments:
        isInstallment && Number.isFinite(parsedTotalInst) && parsedTotalInst > 0
          ? Math.min(600, parsedTotalInst)
          : 0,
      paidInstallments:
        isInstallment && Number.isFinite(parsedPaidInst) && parsedPaidInst > 0
          ? Math.min(parsedTotalInst > 0 ? parsedTotalInst : 600, parsedPaidInst)
          : 0,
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

  const openAbateModal = (exp: VehicleExpense) => {
    setAbatingExpense(exp);
    setAbateCount('1');
    setAbateAdvanceDue(Boolean(exp.dueDate));
    setAbateError(null);
  };

  const handleConfirmAbate = async (e: FormEvent) => {
    e.preventDefault();
    if (!abatingExpense) return;
    setAbateError(null);
    const metrics = getExpenseMetrics(abatingExpense);
    const count = Math.round(Number(abateCount));
    if (!Number.isFinite(count) || count < 1 || count > metrics.remainingCount) {
      setAbateError(`Indique entre 1 e ${metrics.remainingCount} prestações para abater.`);
      return;
    }
    setAbateSaving(true);
    try {
      await onPayInstallment(abatingExpense.id, {
        count,
        advanceDueDate: abateAdvanceDue,
      });
      setAbatingExpense(null);
    } catch (err) {
      setAbateError(err instanceof Error ? err.message : 'Erro ao abater prestação.');
    } finally {
      setAbateSaving(false);
    }
  };

  const handleRevertInstallment = async (exp: VehicleExpense) => {
    setRevertingId(exp.id);
    try {
      await onPayInstallment(exp.id, {
        revert: true,
        advanceDueDate: Boolean(exp.dueDate),
      });
    } finally {
      setRevertingId(null);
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
      'Valor / Prestação',
      'Valor Entrada',
      'Prestações Pagas',
      'Total Prestações',
      'Saldo Restante',
      'Notas',
    ];
    const safeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = filteredExpenses.map((exp) => {
      const veh = vehicleById.get(exp.vehicleId);
      const m = getExpenseMetrics(exp);
      return [
        exp.date,
        safeCell(veh?.name ?? 'Veículo'),
        safeCell(veh?.plate ?? ''),
        safeCell(VEHICLE_CATEGORY_META[exp.category].shortLabel),
        safeCell(exp.title),
        safeCell(exp.provider),
        exp.isPaid ? (m.isPlan ? 'Quitado' : 'Pago') : m.isPlan ? 'Em curso' : 'Pendente',
        exp.dueDate || '',
        exp.odometerKm > 0 ? String(exp.odometerKm) : '',
        exp.amount.toFixed(2),
        m.isPlan ? m.downPayment.toFixed(2) : '',
        m.isPlan ? String(m.paidInstallments) : '',
        m.isPlan ? String(m.totalInstallments) : '',
        m.pendingAmount.toFixed(2),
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
    () => filteredExpenses.reduce((sum, exp) => sum + getExpenseMetrics(exp).totalAmount, 0),
    [filteredExpenses],
  );

  // Live preview inside expense modal for installments
  const modalInstallmentPreview = useMemo(() => {
    if (eCategory !== 'installment') return null;
    const installmentVal = Number(eAmount.replace(',', '.'));
    const downVal = Number((eDownPayment || '0').replace(',', '.'));
    const totalCount = Math.round(Number(eTotalInstallments || '0'));
    const paidCount = Math.round(Number(ePaidInstallments || '0'));
    if (!Number.isFinite(totalCount) || totalCount <= 0) return null;
    const safeInst = Number.isFinite(installmentVal) && installmentVal > 0 ? installmentVal : 0;
    const safeDown = Number.isFinite(downVal) && downVal > 0 ? downVal : 0;
    const safePaid = Math.min(totalCount, Math.max(0, Number.isFinite(paidCount) ? paidCount : 0));
    const remainingCount = Math.max(0, totalCount - safePaid);
    return {
      totalContract: safeDown + totalCount * safeInst,
      paidSoFar: safeDown + safePaid * safeInst,
      remainingBalance: remainingCount * safeInst,
      remainingCount,
    };
  }, [eCategory, eAmount, eDownPayment, eTotalInstallments, ePaidInstallments]);

  const abatingMetrics = abatingExpense ? getExpenseMetrics(abatingExpense) : null;
  const parsedAbateCount = Math.max(
    1,
    Math.min(abatingMetrics?.remainingCount ?? 1, Math.round(Number(abateCount) || 1)),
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
            Controle IUC, Inspeção Periódica, Seguros, Prestações da compra, Oficinas, Combustíveis
            e Portagens por viatura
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
            Já pago: {formatCurrency(summary.totalPaid, currency)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pendentes / Saldo a Abater
          </span>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              summary.totalPending > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatCurrency(summary.totalPending, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            {summary.pendingCount === 0
              ? 'Tudo regularizado'
              : `${summary.pendingCount} ${summary.pendingCount === 1 ? 'registo em aberto' : 'registos em aberto'}`}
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

      {/* Dedicated Installment Financing Section (Prestações da Compra) */}
      {(installmentPlans.length > 0 || (categoryFilter === 'installment' && vehicles.length > 0)) && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Financiamento e Prestações da Compra
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Acompanhe o valor de entrada, prestações contratadas e abata parcelas à medida que
                liquida
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewExpenseModal('installment')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Prestação de Compra
            </button>
          </div>

          {installmentPlans.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Ainda não configurou nenhum plano de prestações com valor de entrada e número de
                prestações contratadas.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {installmentPlans.map((plan) => {
                const veh = vehicleById.get(plan.vehicleId);
                const m = getExpenseMetrics(plan);
                const isDone = m.remainingCount === 0;
                return (
                  <div
                    key={plan.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {plan.title}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                              isDone
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {isDone ? 'Quitado' : `Faltam ${m.remainingCount}`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {veh?.name ?? 'Veículo'}
                          {veh?.plate ? ` (${veh.plate})` : ''}
                          {plan.provider ? ` · ${plan.provider}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditExpenseModal(plan)}
                        className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                        aria-label={`Editar ${plan.title}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-lg p-2.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          Entrada
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 block">
                          {formatCurrency(m.downPayment, currency)}
                        </span>
                      </div>
                      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-lg p-2.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          Prestação
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 block">
                          {formatCurrency(plan.amount, currency)}
                        </span>
                      </div>
                      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-lg p-2.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          Já Abatido
                        </span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 block">
                          {formatCurrency(m.paidAmount, currency)}
                        </span>
                      </div>
                      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-lg p-2.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          Em Falta
                        </span>
                        <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 mt-0.5 block">
                          {formatCurrency(m.pendingAmount, currency)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          <span className="font-mono tabular-nums font-bold">
                            {m.paidInstallments}/{m.totalInstallments}
                          </span>{' '}
                          prestações pagas ({m.progressPct}%)
                        </span>
                        {plan.dueDate && !isDone && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Próx. venc.: {formatShortDate(plan.dueDate)}
                          </span>
                        )}
                      </div>
                      <div className="h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isDone ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-teal-700 dark:bg-teal-500'
                          }`}
                          style={{ width: `${m.progressPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Total contrato: {formatCurrency(m.totalAmount, currency)}
                      </span>
                      <div className="flex items-center gap-2">
                        {m.paidInstallments > 0 && (
                          <button
                            type="button"
                            disabled={revertingId === plan.id}
                            onClick={() => void handleRevertInstallment(plan)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                            title="Desfazer a última prestação abatida"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Desfazer
                          </button>
                        )}
                        {!isDone && (
                          <button
                            type="button"
                            onClick={() => openAbateModal(plan)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Abater Prestação
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
              <option value="paid">Pagos / Quitados</option>
              <option value="pending">Pendentes / Em curso</option>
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
            Registe abastecimentos, IUC, inspeção, seguros, prestações da compra, oficina ou
            portagens para acompanhar os custos reais do veículo.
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
                  <th className="py-2.5 px-4">Descrição / Progresso</th>
                  <th className="py-2.5 px-4">Estado</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                  <th className="py-2.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredExpenses.map((exp) => {
                  const veh = vehicleById.get(exp.vehicleId);
                  const m = getExpenseMetrics(exp);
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
                          {m.isPlan && (
                            <>
                              {exp.provider && <span aria-hidden="true">·</span>}
                              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                Entrada: {formatCurrency(m.downPayment, currency)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400">
                                {m.paidInstallments}/{m.totalInstallments} prest.
                              </span>
                            </>
                          )}
                          {exp.odometerKm > 0 && (
                            <>
                              {(exp.provider || m.isPlan) && <span aria-hidden="true">·</span>}
                              <span className="font-mono tabular-nums">
                                {exp.odometerKm.toLocaleString('pt-PT')} km
                              </span>
                            </>
                          )}
                          {exp.notes && !m.isPlan && (
                            <>
                              {(exp.provider || exp.odometerKm > 0) && (
                                <span aria-hidden="true">·</span>
                              )}
                              <span className="truncate max-w-[200px]">{exp.notes}</span>
                            </>
                          )}
                        </div>
                        {m.isPlan && (
                          <div className="mt-1.5 w-44 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-700 dark:bg-teal-500 rounded-full"
                              style={{ width: `${m.progressPct}%` }}
                            />
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {m.isPlan ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md ${
                              exp.isPaid
                                ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40'
                                : 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50'
                            }`}
                          >
                            {exp.isPaid ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Quitado
                              </>
                            ) : (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                Faltam {m.remainingCount}
                              </>
                            )}
                          </span>
                        ) : (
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
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {formatCurrency(exp.amount, currency)}
                          {m.isPlan ? <span className="text-[11px] font-normal text-slate-500">/mês</span> : null}
                        </div>
                        {m.isPlan && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Falta: {formatCurrency(m.pendingAmount, currency)}
                          </div>
                        )}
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
                            {m.isPlan && m.remainingCount > 0 && (
                              <button
                                type="button"
                                onClick={() => openAbateModal(exp)}
                                className="px-2.5 py-1 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-md transition-colors cursor-pointer mr-1"
                              >
                                Abater
                              </button>
                            )}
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
                  {vSaving
                    ? 'A guardar...'
                    : editingVehicle
                      ? 'Guardar Alterações'
                      : 'Adicionar Veículo'}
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
                    onChange={(e) => {
                      const next = e.target.value as VehicleExpenseCategory;
                      setECategory(next);
                      if (next === 'installment' && !eTotalInstallments) {
                        setETotalInstallments('60');
                        setEIsPaid(false);
                      }
                    }}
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
                  placeholder={
                    eCategory === 'installment'
                      ? 'Ex.: Financiamento Compra Automóvel'
                      : 'Ex.: IUC Anual 2026 / Revisão 60.000 km / Gasóleo'
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {eCategory === 'installment'
                      ? 'Financeira / Banco'
                      : 'Entidade / Oficina / Posto'}
                  </label>
                  <input
                    type="text"
                    value={eProvider}
                    onChange={(e) => setEProvider(e.target.value)}
                    placeholder={
                      eCategory === 'installment'
                        ? 'Ex.: Santander Consumer / Credibom'
                        : 'Ex.: Finanças / Norauto / Galp / Via Verde'
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {eCategory === 'installment'
                      ? `Valor de Cada Prestação (${currency}) *`
                      : `Valor (${currency}) *`}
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

              {/* Installment Financing Fields */}
              {eCategory === 'installment' && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Condições das Prestações da Compra
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Valor de Entrada ({currency})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={eDownPayment}
                        onChange={(e) => setEDownPayment(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Prestações Contratadas
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="600"
                        value={eTotalInstallments}
                        onChange={(e) => setETotalInstallments(e.target.value)}
                        placeholder="Ex.: 60"
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Já Pagas / Abatidas
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={eTotalInstallments ? Number(eTotalInstallments) : 600}
                        value={ePaidInstallments}
                        onChange={(e) => setEPaidInstallments(e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                      />
                    </div>
                  </div>

                  {modalInstallmentPreview && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">
                          Total Contrato
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                          {formatCurrency(modalInstallmentPreview.totalContract, currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">
                          Já Pago (c/ Entrada)
                        </span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(modalInstallmentPreview.paidSoFar, currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">
                          Em Falta ({modalInstallmentPreview.remainingCount}x)
                        </span>
                        <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                          {formatCurrency(modalInstallmentPreview.remainingBalance, currency)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {eCategory === 'installment' ? 'Data do Contrato *' : 'Data do Gasto *'}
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
                    {eCategory === 'installment' ? 'Próximo Vencimento' : 'Vencimento (opcional)'}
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
                  placeholder="Detalhes adicionais, nº contrato, taxa, etc."
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              {!(eCategory === 'installment' && Number(eTotalInstallments) > 0) && (
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={eIsPaid}
                    onChange={(e) => setEIsPaid(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-teal-700 focus:ring-teal-600"
                  />
                  Gasto já pago / liquidado (desmarque se estiver pendente ou agendado)
                </label>
              )}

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

      {/* Abate Installment Modal */}
      {abatingExpense && abatingMetrics && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="abate-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="abate-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Abater Prestações
              </h2>
              <button
                type="button"
                onClick={() => setAbatingExpense(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmAbate} className="p-6 space-y-4">
              {abateError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                >
                  {abateError}
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {abatingExpense.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {vehicleById.get(abatingExpense.vehicleId)?.name ?? 'Veículo'} ·{' '}
                  <span className="font-mono tabular-nums">
                    {abatingMetrics.paidInstallments}/{abatingMetrics.totalInstallments} pagas
                  </span>{' '}
                  (faltam {abatingMetrics.remainingCount})
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Quantas prestações pretende abater agora?
                </label>
                <input
                  type="number"
                  min={1}
                  max={abatingMetrics.remainingCount}
                  required
                  value={abateCount}
                  onChange={(e) => setAbateCount(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs p-3.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/50">
                <div>
                  <span className="text-slate-600 dark:text-slate-400 block">Valor a abater</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                    {formatCurrency(parsedAbateCount * abatingExpense.amount, currency)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600 dark:text-slate-400 block">
                    Saldo após abate
                  </span>
                  <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCurrency(
                      Math.max(0, abatingMetrics.remainingCount - parsedAbateCount) *
                        abatingExpense.amount,
                      currency,
                    )}
                  </span>
                </div>
              </div>

              {abatingExpense.dueDate && (
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={abateAdvanceDue}
                    onChange={(e) => setAbateAdvanceDue(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-teal-700 focus:ring-teal-600"
                  />
                  Avançar data do próximo vencimento em {parsedAbateCount}{' '}
                  {parsedAbateCount === 1 ? 'mês' : 'meses'}
                </label>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAbatingExpense(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={abateSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {abateSaving ? 'A abater...' : 'Confirmar Abatimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
