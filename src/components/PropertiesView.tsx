import {
  BarChart3,
  Building,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Droplets,
  Flame,
  Home,
  Landmark,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Wallet,
  Wifi,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { PropertyDraftInput, PropertyExpenseDraftInput } from '../lib/apiClient';
import {
  formatCurrency,
  formatShortDate,
  getPropertyExpenseMetrics as getExpenseMetrics,
  getTodayISO,
} from '../lib/financeUtils';
import {
  PROPERTY_CATEGORY_META,
  PROPERTY_TYPE_META,
  type CurrencyCode,
  type Property,
  type PropertyExpense,
  type PropertyExpenseCategory,
  type PropertyType,
} from '../types/finance';
import { DateInput } from './DateInput';

interface PropertiesViewProps {
  properties: Property[];
  expenses: PropertyExpense[];
  currency: CurrencyCode;
  loading: boolean;
  onCreateProperty: (draft: PropertyDraftInput) => Promise<void>;
  onUpdateProperty: (id: string, draft: PropertyDraftInput) => Promise<void>;
  onDeleteProperty: (id: string) => Promise<void>;
  onCreateExpense: (draft: PropertyExpenseDraftInput) => Promise<void>;
  onCreateExpensesBatch: (drafts: PropertyExpenseDraftInput[]) => Promise<void>;
  onUpdateExpense: (id: string, draft: PropertyExpenseDraftInput) => Promise<void>;
  onToggleExpensePaid: (id: string, isPaid: boolean) => Promise<void>;
  onPayInstallment: (
    id: string,
    options: { count?: number; advanceDueDate?: boolean; revert?: boolean },
  ) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
}

interface BatchExpenseRow {
  rowId: string;
  category: PropertyExpenseCategory;
  title: string;
  provider: string;
  amount: string;
  date: string;
  isPaid: boolean;
}

function makeBatchRow(
  category: PropertyExpenseCategory,
  date: string,
  title = '',
): BatchExpenseRow {
  return {
    rowId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    category,
    title,
    provider: '',
    amount: '',
    date,
    isPaid: true,
  };
}

function getBatchPlaceholder(category: PropertyExpenseCategory, yearStr: string): string {
  switch (category) {
    case 'rent':
      return 'Ex.: Renda Mensal Casa';
    case 'mortgage':
      return 'Ex.: Prestação Crédito Habitação';
    case 'condo':
      return `Ex.: Condomínio / IMI ${yearStr}`;
    case 'water':
      return 'Ex.: Fatura Água e Saneamento';
    case 'electricity':
      return 'Ex.: Fatura Eletricidade';
    case 'gas':
      return 'Ex.: Fatura Gás / Botija';
    case 'telecom':
      return 'Ex.: Pacote TV + Telefone + Móvel';
    case 'internet':
      return 'Ex.: Fibra Internet Casa';
    case 'maintenance':
      return 'Ex.: Reparação / Pintura / Canalizador';
    default:
      return 'Ex.: Outros custos da habitação';
  }
}

const PROPERTY_CATEGORIES: PropertyExpenseCategory[] = [
  'rent',
  'mortgage',
  'condo',
  'water',
  'electricity',
  'gas',
  'telecom',
  'internet',
  'maintenance',
  'other',
];

const PROPERTY_TYPES: PropertyType[] = ['own', 'rented', 'other'];

function PropertyCategoryIcon({ category }: { category: PropertyExpenseCategory }) {
  const cls = 'w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0';
  switch (category) {
    case 'rent':
      return <Home className={cls} />;
    case 'mortgage':
      return <Landmark className={cls} />;
    case 'condo':
      return <Building className={cls} />;
    case 'water':
      return <Droplets className={cls} />;
    case 'electricity':
      return <Zap className={cls} />;
    case 'gas':
      return <Flame className={cls} />;
    case 'telecom':
      return <Smartphone className={cls} />;
    case 'internet':
      return <Wifi className={cls} />;
    case 'maintenance':
      return <Wrench className={cls} />;
    default:
      return <Wallet className={cls} />;
  }
}

export function PropertiesView({
  properties,
  expenses,
  currency,
  loading,
  onCreateProperty,
  onUpdateProperty,
  onDeleteProperty,
  onCreateExpense,
  onCreateExpensesBatch,
  onUpdateExpense,
  onToggleExpensePaid,
  onPayInstallment,
  onDeleteExpense,
}: PropertiesViewProps) {
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PropertyExpenseCategory>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [paidFilter, setPaidFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Confirmations & Busy states
  const [confirmDeletePropertyId, setConfirmDeletePropertyId] = useState<string | null>(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);

  // Property Modal State
  const [propertyModalOpen, setPropertyModalOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [pName, setPName] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pType, setPType] = useState<PropertyType>('own');
  const [pNotes, setPNotes] = useState('');
  const [pError, setPError] = useState<string | null>(null);
  const [pSaving, setPSaving] = useState(false);

  // Expense Modal State (Single & Batch Multi-Expense)
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseModalMode, setExpenseModalMode] = useState<'single' | 'batch'>('single');
  const [editingExpense, setEditingExpense] = useState<PropertyExpense | null>(null);
  const [ePropertyId, setEPropertyId] = useState('');
  const [eCategory, setECategory] = useState<PropertyExpenseCategory>('rent');
  const [eTitle, setETitle] = useState('');
  const [eProvider, setEProvider] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState(getTodayISO());
  const [eDueDate, setEDueDate] = useState('');
  const [eIsPaid, setEIsPaid] = useState(true);
  const [eDownPayment, setEDownPayment] = useState('');
  const [eTotalInstallments, setETotalInstallments] = useState('');
  const [ePaidInstallments, setEPaidInstallments] = useState('0');
  const [eNotes, setENotes] = useState('');
  const [eError, setEError] = useState<string | null>(null);
  const [eSuccessNotice, setESuccessNotice] = useState<string | null>(null);
  const [eSaving, setESaving] = useState(false);
  const [batchRows, setBatchRows] = useState<BatchExpenseRow[]>([]);

  // Pay/Abate Mortgage Modal State
  const [abatingExpense, setAbatingExpense] = useState<PropertyExpense | null>(null);
  const [abateCount, setAbateCount] = useState('1');
  const [abateAdvanceDue, setAbateAdvanceDue] = useState(true);
  const [abateSaving, setAbateSaving] = useState(false);
  const [abateError, setAbateError] = useState<string | null>(null);

  const propertyById = useMemo(() => {
    const map = new Map<string, Property>();
    for (const p of properties) {
      map.set(p.id, p);
    }
    return map;
  }, [properties]);

  const effectiveSelectedPropertyId =
    selectedPropertyId !== 'all' && !propertyById.has(selectedPropertyId)
      ? 'all'
      : selectedPropertyId;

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

  const propertyScopedExpenses = useMemo(() => {
    return expenses.filter((exp) => {
      if (
        effectiveSelectedPropertyId !== 'all' &&
        exp.propertyId !== effectiveSelectedPropertyId
      ) {
        return false;
      }
      if (yearFilter !== 'all') {
        const matchesDate = exp.date.startsWith(yearFilter);
        const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
        if (!matchesDate && !matchesDue) return false;
      }
      return true;
    });
  }, [expenses, effectiveSelectedPropertyId, yearFilter]);

  const mortgagePlans = useMemo(() => {
    return propertyScopedExpenses.filter(
      (exp) => exp.category === 'mortgage' && (exp.totalInstallments || 0) > 0,
    );
  }, [propertyScopedExpenses]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return propertyScopedExpenses.filter((exp) => {
      if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false;
      if (paidFilter === 'paid' && !exp.isPaid) return false;
      if (paidFilter === 'pending' && exp.isPaid) return false;
      if (!q) return true;
      const prop = propertyById.get(exp.propertyId);
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.provider.toLowerCase().includes(q) ||
        exp.notes.toLowerCase().includes(q) ||
        (prop?.name.toLowerCase().includes(q) ?? false) ||
        (prop?.address.toLowerCase().includes(q) ?? false)
      );
    });
  }, [propertyScopedExpenses, categoryFilter, paidFilter, searchQuery, propertyById]);

  const summary = useMemo(() => {
    let totalAll = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let pendingCount = 0;
    let housingCore = 0; // rent + mortgage + condo
    let utilities = 0; // water + electricity + gas
    let telecomAndInternet = 0; // telecom + internet

    const byCategory: Record<PropertyExpenseCategory, number> = {
      rent: 0,
      mortgage: 0,
      condo: 0,
      water: 0,
      electricity: 0,
      gas: 0,
      telecom: 0,
      internet: 0,
      maintenance: 0,
      other: 0,
    };

    for (const exp of propertyScopedExpenses) {
      const m = getExpenseMetrics(exp);
      totalAll += m.totalAmount;
      totalPaid += m.paidAmount;
      totalPending += m.pendingAmount;
      byCategory[exp.category] += m.totalAmount;
      if (!exp.isPaid) {
        pendingCount += 1;
      }
      if (exp.category === 'rent' || exp.category === 'mortgage' || exp.category === 'condo') {
        housingCore += m.totalAmount;
      } else if (
        exp.category === 'water' ||
        exp.category === 'electricity' ||
        exp.category === 'gas'
      ) {
        utilities += m.totalAmount;
      } else if (exp.category === 'telecom' || exp.category === 'internet') {
        telecomAndInternet += m.totalAmount;
      }
    }

    return {
      totalAll,
      totalPaid,
      totalPending,
      pendingCount,
      housingCore,
      utilities,
      telecomAndInternet,
      byCategory,
    };
  }, [propertyScopedExpenses]);

  const totalsByProperty = useMemo(() => {
    const map = new Map<string, { total: number; pending: number; count: number }>();
    for (const exp of expenses) {
      if (yearFilter !== 'all') {
        const matchesDate = exp.date.startsWith(yearFilter);
        const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
        if (!matchesDate && !matchesDue) continue;
      }
      const m = getExpenseMetrics(exp);
      const cur = map.get(exp.propertyId) ?? { total: 0, pending: 0, count: 0 };
      cur.total += m.totalAmount;
      cur.pending += m.pendingAmount;
      cur.count += 1;
      map.set(exp.propertyId, cur);
    }
    return map;
  }, [expenses, yearFilter]);

  const annualBreakdown = useMemo(() => {
    interface YearRow {
      year: string;
      rentAndMortgage: number;
      condo: number;
      water: number;
      electricity: number;
      gas: number;
      telecomAndInternet: number;
      maintenanceAndOther: number;
      total: number;
      paid: number;
      pending: number;
      count: number;
    }

    const byYear = new Map<string, YearRow>();
    const propMatches = expenses.filter(
      (exp) =>
        effectiveSelectedPropertyId === 'all' || exp.propertyId === effectiveSelectedPropertyId,
    );

    for (const exp of propMatches) {
      const yearStr =
        (exp.date && exp.date.length >= 4 ? exp.date.slice(0, 4) : '') ||
        (exp.dueDate && exp.dueDate.length >= 4 ? exp.dueDate.slice(0, 4) : '') ||
        String(new Date().getFullYear());

      const m = getExpenseMetrics(exp);
      const annualContribution = m.isPlan ? m.paidAmount : m.totalAmount;

      const cur = byYear.get(yearStr) ?? {
        year: yearStr,
        rentAndMortgage: 0,
        condo: 0,
        water: 0,
        electricity: 0,
        gas: 0,
        telecomAndInternet: 0,
        maintenanceAndOther: 0,
        total: 0,
        paid: 0,
        pending: 0,
        count: 0,
      };

      if (exp.category === 'rent' || exp.category === 'mortgage') {
        cur.rentAndMortgage += annualContribution;
      } else if (exp.category === 'condo') {
        cur.condo += annualContribution;
      } else if (exp.category === 'water') {
        cur.water += annualContribution;
      } else if (exp.category === 'electricity') {
        cur.electricity += annualContribution;
      } else if (exp.category === 'gas') {
        cur.gas += annualContribution;
      } else if (exp.category === 'telecom' || exp.category === 'internet') {
        cur.telecomAndInternet += annualContribution;
      } else {
        cur.maintenanceAndOther += annualContribution;
      }

      cur.total += annualContribution;
      cur.paid += m.paidAmount;
      cur.pending += m.isPlan ? 0 : m.pendingAmount;
      cur.count += 1;
      byYear.set(yearStr, cur);
    }

    const rows = Array.from(byYear.values()).sort((a, b) => b.year.localeCompare(a.year));
    const grandTotal: YearRow = rows.reduce(
      (acc, r) => ({
        year: 'Total',
        rentAndMortgage: acc.rentAndMortgage + r.rentAndMortgage,
        condo: acc.condo + r.condo,
        water: acc.water + r.water,
        electricity: acc.electricity + r.electricity,
        gas: acc.gas + r.gas,
        telecomAndInternet: acc.telecomAndInternet + r.telecomAndInternet,
        maintenanceAndOther: acc.maintenanceAndOther + r.maintenanceAndOther,
        total: acc.total + r.total,
        paid: acc.paid + r.paid,
        pending: acc.pending + r.pending,
        count: acc.count + r.count,
      }),
      {
        year: 'Total',
        rentAndMortgage: 0,
        condo: 0,
        water: 0,
        electricity: 0,
        gas: 0,
        telecomAndInternet: 0,
        maintenanceAndOther: 0,
        total: 0,
        paid: 0,
        pending: 0,
        count: 0,
      },
    );

    return { rows, grandTotal };
  }, [expenses, effectiveSelectedPropertyId]);

  const perPropertyAnnualSummary = useMemo(() => {
    return properties.map((p) => {
      let housingCore = 0;
      let utilities = 0;
      let telecomAndInternet = 0;
      let maintenanceAndOther = 0;
      let total = 0;
      let count = 0;

      for (const exp of expenses) {
        if (exp.propertyId !== p.id) continue;
        if (yearFilter !== 'all') {
          const matchesDate = exp.date.startsWith(yearFilter);
          const matchesDue = exp.dueDate ? exp.dueDate.startsWith(yearFilter) : false;
          if (!matchesDate && !matchesDue) continue;
        }
        const m = getExpenseMetrics(exp);
        const amt = m.isPlan ? m.paidAmount : m.totalAmount;
        if (exp.category === 'rent' || exp.category === 'mortgage' || exp.category === 'condo') {
          housingCore += amt;
        } else if (
          exp.category === 'water' ||
          exp.category === 'electricity' ||
          exp.category === 'gas'
        ) {
          utilities += amt;
        } else if (exp.category === 'telecom' || exp.category === 'internet') {
          telecomAndInternet += amt;
        } else {
          maintenanceAndOther += amt;
        }
        total += amt;
        count += 1;
      }

      return {
        property: p,
        housingCore,
        utilities,
        telecomAndInternet,
        maintenanceAndOther,
        total,
        count,
      };
    });
  }, [properties, expenses, yearFilter]);

  const openNewPropertyModal = () => {
    setEditingProperty(null);
    setPName('');
    setPAddress('');
    setPType('own');
    setPNotes('');
    setPError(null);
    setPropertyModalOpen(true);
  };

  const openEditPropertyModal = (p: Property) => {
    setEditingProperty(p);
    setPName(p.name);
    setPAddress(p.address);
    setPType(p.propertyType);
    setPNotes(p.notes);
    setPError(null);
    setPropertyModalOpen(true);
  };

  const handleSubmitProperty = async (e: FormEvent) => {
    e.preventDefault();
    setPError(null);
    if (!pName.trim()) {
      setPError('Indique a designação do imóvel (ex.: Casa Principal).');
      return;
    }
    const draft: PropertyDraftInput = {
      name: pName.trim(),
      address: pAddress.trim(),
      propertyType: pType,
      notes: pNotes.trim(),
    };
    setPSaving(true);
    try {
      if (editingProperty) {
        await onUpdateProperty(editingProperty.id, draft);
      } else {
        await onCreateProperty(draft);
      }
      setPropertyModalOpen(false);
      setEditingProperty(null);
    } catch (err) {
      setPError(err instanceof Error ? err.message : 'Erro ao guardar imóvel.');
    } finally {
      setPSaving(false);
    }
  };

  const getDefaultDateForModal = () => {
    const today = getTodayISO();
    if (yearFilter !== 'all' && !today.startsWith(yearFilter)) {
      return `${yearFilter}-${today.slice(5)}`;
    }
    return today;
  };

  const openNewExpenseModal = (
    presetCategory?: PropertyExpenseCategory,
    initialMode: 'single' | 'batch' = 'single',
  ) => {
    if (properties.length === 0) {
      openNewPropertyModal();
      return;
    }
    const defaultPropId =
      effectiveSelectedPropertyId !== 'all' ? effectiveSelectedPropertyId : properties[0].id;
    const selectedProp = propertyById.get(defaultPropId);
    const defaultCat: PropertyExpenseCategory =
      selectedProp?.propertyType === 'rented' ? 'rent' : 'water';
    const cat = presetCategory ?? (categoryFilter !== 'all' ? categoryFilter : defaultCat);
    const defaultDate = getDefaultDateForModal();

    setEditingExpense(null);
    setExpenseModalMode(initialMode);
    setEPropertyId(defaultPropId);
    setECategory(cat);
    setETitle('');
    setEProvider('');
    setEAmount('');
    setEDate(defaultDate);
    setEDueDate('');
    setEIsPaid(cat !== 'mortgage');
    setEDownPayment('');
    setETotalInstallments(cat === 'mortgage' ? '360' : '');
    setEPaidInstallments('0');
    setENotes('');
    setEError(null);
    setESuccessNotice(null);

    const baseRowCat: PropertyExpenseCategory =
      selectedProp?.propertyType === 'rented' ? 'rent' : 'mortgage';
    const starterCats: PropertyExpenseCategory[] = [
      baseRowCat,
      'water',
      'electricity',
      'gas',
      'telecom',
      'internet',
    ];
    setBatchRows(starterCats.map((c) => makeBatchRow(c, defaultDate)));
    setExpenseModalOpen(true);
  };

  const openEditExpenseModal = (exp: PropertyExpense) => {
    setEditingExpense(exp);
    setExpenseModalMode('single');
    setEPropertyId(exp.propertyId);
    setECategory(exp.category);
    setETitle(exp.title);
    setEProvider(exp.provider);
    setEAmount(String(exp.amount));
    setEDate(exp.date);
    setEDueDate(exp.dueDate || '');
    setEIsPaid(exp.isPaid);
    setEDownPayment(exp.downPayment > 0 ? String(exp.downPayment) : '');
    setETotalInstallments(exp.totalInstallments > 0 ? String(exp.totalInstallments) : '');
    setEPaidInstallments(String(exp.paidInstallments || 0));
    setENotes(exp.notes);
    setEError(null);
    setESuccessNotice(null);
    setExpenseModalOpen(true);
  };

  const updateBatchRow = (rowId: string, patch: Partial<BatchExpenseRow>) => {
    setBatchRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const addBatchRow = (category: PropertyExpenseCategory) => {
    const defaultDate = getDefaultDateForModal();
    setBatchRows((prev) => [...prev, makeBatchRow(category, defaultDate)]);
  };

  const removeBatchRow = (rowId: string) => {
    setBatchRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  };

  const batchSummary = useMemo(() => {
    let validCount = 0;
    let totalAmount = 0;
    let paidAmount = 0;
    let pendingAmount = 0;
    for (const row of batchRows) {
      const amt = Number(row.amount.replace(',', '.'));
      if (Number.isFinite(amt) && amt > 0) {
        validCount += 1;
        totalAmount += amt;
        if (row.isPaid) paidAmount += amt;
        else pendingAmount += amt;
      }
    }
    return { validCount, totalAmount, paidAmount, pendingAmount };
  }, [batchRows]);

  const submitSingleExpense = async (keepOpenForNext: boolean) => {
    setEError(null);
    setESuccessNotice(null);
    if (!ePropertyId) {
      setEError('Selecione o imóvel.');
      return;
    }
    if (!eTitle.trim()) {
      setEError('Indique a descrição do custo.');
      return;
    }
    const parsedAmount = Number(eAmount.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setEError('Indique um valor válido superior a zero.');
      return;
    }

    const isMortgage = eCategory === 'mortgage';
    const parsedDown = isMortgage ? Number((eDownPayment || '0').replace(',', '.')) : 0;
    const parsedTotalInst = isMortgage ? Math.round(Number(eTotalInstallments || '0')) : 0;
    const parsedPaidInst = isMortgage ? Math.round(Number(ePaidInstallments || '0')) : 0;

    if (isMortgage && (!Number.isFinite(parsedDown) || parsedDown < 0)) {
      setEError('Indique um valor de entrada válido (0 ou superior).');
      return;
    }
    if (isMortgage && parsedTotalInst > 0 && parsedPaidInst > parsedTotalInst) {
      setEError('As prestações já pagas não podem ultrapassar o total contratado.');
      return;
    }

    const isoDatePattern = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
    if (eDate && !isoDatePattern.test(eDate)) {
      setEError('Introduza uma data válida no formato DD/MM/AAAA.');
      return;
    }
    if (eDueDate && !isoDatePattern.test(eDueDate)) {
      setEError('Introduza uma data de vencimento válida no formato DD/MM/AAAA ou deixe em branco.');
      return;
    }

    const draft: PropertyExpenseDraftInput = {
      propertyId: ePropertyId,
      category: eCategory,
      title: eTitle.trim(),
      provider: eProvider.trim(),
      amount: parsedAmount,
      date: eDate || getTodayISO(),
      dueDate: eDueDate || '',
      isPaid:
        isMortgage && parsedTotalInst > 0 ? parsedPaidInst >= parsedTotalInst : eIsPaid,
      downPayment: isMortgage && Number.isFinite(parsedDown) && parsedDown > 0 ? parsedDown : 0,
      totalInstallments:
        isMortgage && Number.isFinite(parsedTotalInst) && parsedTotalInst > 0
          ? Math.min(600, parsedTotalInst)
          : 0,
      paidInstallments:
        isMortgage && Number.isFinite(parsedPaidInst) && parsedPaidInst > 0
          ? Math.min(parsedTotalInst > 0 ? parsedTotalInst : 600, parsedPaidInst)
          : 0,
      notes: eNotes.trim(),
    };

    setESaving(true);
    try {
      if (editingExpense) {
        await onUpdateExpense(editingExpense.id, draft);
        setExpenseModalOpen(false);
        setEditingExpense(null);
      } else {
        await onCreateExpense(draft);
        if (keepOpenForNext) {
          setETitle('');
          setEProvider('');
          setEAmount('');
          setEDueDate('');
          setENotes('');
          setESuccessNotice(
            `Custo "${draft.title}" (${formatCurrency(draft.amount, currency)}) registado. Pode adicionar o próximo.`,
          );
        } else {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }
      }
    } catch (err) {
      setEError(err instanceof Error ? err.message : 'Erro ao guardar custo do imóvel.');
    } finally {
      setESaving(false);
    }
  };

  const handleSubmitBatchExpenses = async (e: FormEvent) => {
    e.preventDefault();
    setEError(null);
    setESuccessNotice(null);

    if (!ePropertyId) {
      setEError('Selecione o imóvel.');
      return;
    }

    const drafts: PropertyExpenseDraftInput[] = [];
    for (let i = 0; i < batchRows.length; i++) {
      const row = batchRows[i];
      const hasAnyValue =
        row.amount.trim() !== '' || row.title.trim() !== '' || row.provider.trim() !== '';
      if (!hasAnyValue) continue;

      const parsedAmount = Number(row.amount.replace(',', '.'));
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setEError(
          `Na linha ${i + 1} (${PROPERTY_CATEGORY_META[row.category].shortLabel}), indique um valor válido superior a zero.`,
        );
        return;
      }

      const isoDatePattern = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
      if (row.date && !isoDatePattern.test(row.date)) {
        setEError(
          `Na linha ${i + 1} (${PROPERTY_CATEGORY_META[row.category].shortLabel}), introduza uma data válida no formato DD/MM/AAAA.`,
        );
        return;
      }

      const rowDate = row.date || getTodayISO();
      const rowMonthYear = `${rowDate.slice(5, 7)}/${rowDate.slice(0, 4)}`;
      const fallbackTitle = `${PROPERTY_CATEGORY_META[row.category].shortLabel} ${rowMonthYear}`;

      drafts.push({
        propertyId: ePropertyId,
        category: row.category,
        title: row.title.trim() || fallbackTitle,
        provider: row.provider.trim(),
        amount: parsedAmount,
        date: rowDate,
        dueDate: '',
        isPaid: row.isPaid,
        downPayment: 0,
        totalInstallments: 0,
        paidInstallments: 0,
        notes: '',
      });
    }

    if (drafts.length === 0) {
      setEError('Preencha o valor de pelo menos uma despesa para guardar.');
      return;
    }

    setESaving(true);
    try {
      await onCreateExpensesBatch(drafts);
      setExpenseModalOpen(false);
    } catch (err) {
      setEError(err instanceof Error ? err.message : 'Erro ao guardar as despesas.');
    } finally {
      setESaving(false);
    }
  };

  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    await submitSingleExpense(false);
  };

  const openAbateModal = (exp: PropertyExpense) => {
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

  const handleRevertInstallment = async (exp: PropertyExpense) => {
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

  const handleTogglePaid = async (exp: PropertyExpense) => {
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
      'Imóvel',
      'Tipo',
      'Categoria',
      'Descrição',
      'Entidade',
      'Estado',
      'Vencimento',
      'Valor / Prestação',
      'Valor Entrada',
      'Prestações Pagas',
      'Total Prestações',
      'Saldo Restante',
      'Notas',
    ];
    const safeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = filteredExpenses.map((exp) => {
      const prop = propertyById.get(exp.propertyId);
      const m = getExpenseMetrics(exp);
      return [
        exp.date,
        safeCell(prop?.name ?? 'Imóvel'),
        safeCell(prop ? PROPERTY_TYPE_META[prop.propertyType].shortLabel : ''),
        safeCell(PROPERTY_CATEGORY_META[exp.category].shortLabel),
        safeCell(exp.title),
        safeCell(exp.provider),
        exp.isPaid ? (m.isPlan ? 'Quitado' : 'Pago') : m.isPlan ? 'Em curso' : 'Pendente',
        exp.dueDate || '',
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
    link.download = 'custos-imoveis.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, exp) => sum + getExpenseMetrics(exp).totalAmount, 0),
    [filteredExpenses],
  );

  const modalMortgagePreview = useMemo(() => {
    if (eCategory !== 'mortgage') return null;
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
            Gestão de Imóveis e Habitação
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Controle renda, prestação da casa, condomínio, água, luz, gás, telecomunicações e
            internet por imóvel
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
            onClick={openNewPropertyModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Novo Imóvel
          </button>

          <button
            type="button"
            onClick={() => openNewExpenseModal(undefined, 'batch')}
            disabled={properties.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-4 h-4" />
            Contas do Mês (Lote)
          </button>

          <button
            type="button"
            onClick={() => openNewExpenseModal(undefined, 'single')}
            disabled={properties.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Registar Custo
          </button>
        </div>
      </div>

      {/* Property Selector Cards */}
      {properties.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSelectedPropertyId('all')}
            className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
              effectiveSelectedPropertyId === 'all'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600/15 dark:text-slate-100 dark:border-teal-500/50'
                : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold ${
                  effectiveSelectedPropertyId === 'all'
                    ? 'text-teal-300 dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Património & Habitação
              </span>
              <Home className="w-4 h-4 opacity-70" />
            </div>
            <p className="text-base font-bold mt-1">
              Todos os Imóveis ({properties.length})
            </p>
            <p
              className={`text-xs font-mono tabular-nums mt-1.5 ${
                effectiveSelectedPropertyId === 'all'
                  ? 'text-slate-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {formatCurrency(
                Array.from(totalsByProperty.values()).reduce((s, x) => s + x.total, 0),
                currency,
              )}
            </p>
          </button>

          {properties.map((p) => {
            const isSelected = effectiveSelectedPropertyId === p.id;
            const stats = totalsByProperty.get(p.id) ?? { total: 0, pending: 0, count: 0 };
            return (
              <div
                key={p.id}
                className={`rounded-xl border p-4 transition-colors flex flex-col justify-between ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600/15 dark:text-slate-100 dark:border-teal-500/50'
                    : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedPropertyId(p.id)}
                  className="text-left w-full cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold ${
                        isSelected
                          ? 'text-teal-300 dark:text-teal-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {PROPERTY_TYPE_META[p.propertyType].shortLabel}
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {stats.count} {stats.count === 1 ? 'registo' : 'registos'}
                    </span>
                  </div>
                  <p className="text-sm font-bold mt-1 truncate">{p.name}</p>
                  {p.address && (
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {p.address}
                    </p>
                  )}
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
                  {confirmDeletePropertyId === p.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteProperty(p.id);
                          setConfirmDeletePropertyId(null);
                        }}
                        className="px-2 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePropertyId(null)}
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
                        onClick={() => openEditPropertyModal(p)}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          isSelected
                            ? 'text-slate-300 hover:text-white hover:bg-slate-800'
                            : 'text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                        aria-label={`Editar ${p.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePropertyId(p.id)}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          isSelected
                            ? 'text-slate-300 hover:text-red-300 hover:bg-slate-800'
                            : 'text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                        }`}
                        aria-label={`Eliminar ${p.name}`}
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
            {yearFilter === 'all' ? 'Total Geral do Imóvel' : `Total em ${yearFilter}`}
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.totalAll, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            Já pago: {formatCurrency(summary.totalPaid, currency)}
            {summary.totalPending > 0
              ? ` · Pendente: ${formatCurrency(summary.totalPending, currency)}`
              : ''}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Renda, Prestação e Condomínio
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.housingCore, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            Renda: {formatCurrency(summary.byCategory.rent, currency)} · Prestação:{' '}
            {formatCurrency(summary.byCategory.mortgage, currency)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Água, Luz e Gás
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.utilities, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            Água: {formatCurrency(summary.byCategory.water, currency)} · Luz:{' '}
            {formatCurrency(summary.byCategory.electricity, currency)} · Gás:{' '}
            {formatCurrency(summary.byCategory.gas, currency)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Telecomunicações e Internet
          </span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatCurrency(summary.telecomAndInternet, currency)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-mono tabular-nums">
            {summary.pendingCount > 0
              ? `${summary.pendingCount} ${summary.pendingCount === 1 ? 'conta em aberto' : 'contas em aberto'}`
              : 'Tudo regularizado'}
          </span>
        </div>
      </div>

      {/* Annual Breakdown Table */}
      {properties.length > 0 && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Resumo Geral Anual{' '}
                  {effectiveSelectedPropertyId === 'all'
                    ? '(Todos os Imóveis)'
                    : `— ${propertyById.get(effectiveSelectedPropertyId)?.name ?? 'Imóvel'}`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Visão consolidada de Renda, Prestação, Condomínio/IMI, Água, Luz, Gás,
                  Telecomunicações e Internet
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setYearFilter('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    yearFilter === 'all'
                      ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Todos
                </button>
                {availableYears.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setYearFilter(yr)}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      yearFilter === yr
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => openNewExpenseModal(undefined, 'batch')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Lançar Contas
              </button>
            </div>
          </div>

          {annualBreakdown.rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Registe despesas do imóvel para visualizar o resumo anual por categoria.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-5">Ano</th>
                      <th className="py-2.5 px-3 text-right">Renda / Prest.</th>
                      <th className="py-2.5 px-3 text-right">Condom./IMI</th>
                      <th className="py-2.5 px-3 text-right">Água</th>
                      <th className="py-2.5 px-3 text-right">Luz</th>
                      <th className="py-2.5 px-3 text-right">Gás</th>
                      <th className="py-2.5 px-3 text-right">Telecom/Net</th>
                      <th className="py-2.5 px-3 text-right">Manut./Outros</th>
                      <th className="py-2.5 px-4 text-right">Total Anual</th>
                      <th className="py-2.5 px-5 text-right">Média/Mês</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {annualBreakdown.rows.map((row) => {
                      const isActiveYear = yearFilter === row.year;
                      return (
                        <tr
                          key={row.year}
                          onClick={() =>
                            setYearFilter((prev) => (prev === row.year ? 'all' : row.year))
                          }
                          className={`cursor-pointer transition-colors ${
                            isActiveYear
                              ? 'bg-teal-50/60 dark:bg-teal-950/30'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/60'
                          }`}
                          title="Clique para filtrar os registos por este ano"
                        >
                          <td className="py-3 px-5 font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            <span>{row.year}</span>
                            <span className="ml-2 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              {row.count} desp.
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.rentAndMortgage > 0
                              ? formatCurrency(row.rentAndMortgage, currency)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.condo > 0 ? formatCurrency(row.condo, currency) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.water > 0 ? formatCurrency(row.water, currency) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.electricity > 0 ? formatCurrency(row.electricity, currency) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.gas > 0 ? formatCurrency(row.gas, currency) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.telecomAndInternet > 0
                              ? formatCurrency(row.telecomAndInternet, currency)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.maintenanceAndOther > 0
                              ? formatCurrency(row.maintenanceAndOther, currency)
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatCurrency(row.total, currency)}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold whitespace-nowrap">
                            {formatCurrency(row.total / 12, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {annualBreakdown.rows.length > 1 && (
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/90 text-xs font-bold">
                        <td className="py-3 px-5 text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          Total Geral ({annualBreakdown.rows.length} anos)
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.rentAndMortgage, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.condo, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.water, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.electricity, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.gas, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.telecomAndInternet, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.maintenanceAndOther, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(annualBreakdown.grandTotal.total, currency)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400 whitespace-nowrap">
                          {formatCurrency(
                            annualBreakdown.grandTotal.total / (annualBreakdown.rows.length * 12),
                            currency,
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {effectiveSelectedPropertyId === 'all' && properties.length > 1 && (
                <div className="border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 bg-slate-50/50 dark:bg-slate-900/40">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Totais por Imóvel ({yearFilter === 'all' ? 'Todos os anos' : `Ano ${yearFilter}`})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {perPropertyAnnualSummary.map((item) => (
                      <button
                        key={item.property.id}
                        type="button"
                        onClick={() => setSelectedPropertyId(item.property.id)}
                        className="text-left p-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-teal-600/60 dark:hover:border-teal-500/60 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.property.name}
                          </span>
                          <span className="text-xs font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                            {formatCurrency(item.total, currency)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          <span>
                            Água/Luz/Gás: {formatCurrency(item.utilities, currency)}
                          </span>
                          <span>{formatCurrency(item.total / 12, currency)}/mês</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
                Clique numa linha de ano para filtrar os registos. Nas prestações da casa com
                financiamento contabiliza-se o valor já pago (entrada e parcelas abatidas).
              </div>
            </>
          )}
        </div>
      )}

      {/* Dedicated Mortgage Installment Section */}
      {(mortgagePlans.length > 0 || (categoryFilter === 'mortgage' && properties.length > 0)) && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Crédito Habitação e Prestações da Casa
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Acompanhe o valor de entrada, número de prestações e abata parcelas à medida que
                liquida
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewExpenseModal('mortgage')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Prestação da Casa
            </button>
          </div>

          {mortgagePlans.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Ainda não configurou nenhum plano de crédito habitação com entrada e número de
                prestações contratadas.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {mortgagePlans.map((plan) => {
                const prop = propertyById.get(plan.propertyId);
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
                          {prop?.name ?? 'Imóvel'}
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
                          Já Pago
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
              Distribuição por Tipo de Custo do Imóvel
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {yearFilter === 'all' ? 'Todos os anos' : `Ano ${yearFilter}`}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-5 gap-3">
            {PROPERTY_CATEGORIES.map((cat) => {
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
                    <PropertyCategoryIcon category={cat} />
                    <span className="truncate">{PROPERTY_CATEGORY_META[cat].shortLabel}</span>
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
            {PROPERTY_CATEGORIES.map((cat) => (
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
                {PROPERTY_CATEGORY_META[cat].shortLabel}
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
                placeholder="Pesquisar conta ou operadora..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500 w-52"
              />
            </div>

            <select
              aria-label="Filtrar custos do imóvel por ano"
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
              aria-label="Filtrar custos do imóvel por estado de pagamento"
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

      {/* Empty States or Expenses Table */}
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
      ) : properties.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-teal-400 flex items-center justify-center mx-auto mb-4">
            <Home className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Adicione o seu primeiro imóvel
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
            Registe a sua casa ou apartamento para controlar renda, prestação da casa, condomínio,
            água, luz, gás, telecomunicações e internet num único local.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={openNewPropertyModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Adicionar Primeiro Imóvel
            </button>
          </div>
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {propertyScopedExpenses.length === 0
              ? 'Ainda não existem custos registados para este imóvel'
              : 'Nenhum custo corresponde aos filtros selecionados'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Registe renda, prestação da casa, água, luz, gás, telecomunicações, internet ou
            manutenção.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openNewExpenseModal()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registar Custo
            </button>
            <button
              type="button"
              onClick={() => openNewExpenseModal(undefined, 'batch')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-xs font-semibold rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              Lançar Contas do Mês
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
                  <th className="py-2.5 px-4">Imóvel</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4">Descrição / Progresso</th>
                  <th className="py-2.5 px-4">Estado</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                  <th className="py-2.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredExpenses.map((exp) => {
                  const prop = propertyById.get(exp.propertyId);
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
                          {prop?.name ?? 'Imóvel'}
                        </div>
                        {prop && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {PROPERTY_TYPE_META[prop.propertyType].shortLabel}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                          <PropertyCategoryIcon category={exp.category} />
                          <span>{PROPERTY_CATEGORY_META[exp.category].shortLabel}</span>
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
                          {exp.notes && !m.isPlan && (
                            <>
                              {exp.provider && <span aria-hidden="true">·</span>}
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
                          {m.isPlan ? (
                            <span className="text-[11px] font-normal text-slate-500">/mês</span>
                          ) : null}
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

      {/* Property Modal */}
      {propertyModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="property-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="property-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {editingProperty ? 'Editar Imóvel' : 'Novo Imóvel'}
              </h2>
              <button
                type="button"
                onClick={() => setPropertyModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitProperty} className="p-6 space-y-4">
              {pError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                >
                  {pError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome / Designação *
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ex.: Apartamento T2 Lisboa / Casa Principal"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Regime do Imóvel
                </label>
                <select
                  value={pType}
                  onChange={(e) => setPType(e.target.value as PropertyType)}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                >
                  {PROPERTY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {PROPERTY_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Morada / Localização
                </label>
                <input
                  type="text"
                  value={pAddress}
                  onChange={(e) => setPAddress(e.target.value)}
                  placeholder="Ex.: Av. da Liberdade, 120, 3º Esq."
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Notas
                </label>
                <input
                  type="text"
                  value={pNotes}
                  onChange={(e) => setPNotes(e.target.value)}
                  placeholder="Ex.: Dia do vencimento da renda, senhorio ou nº contrato"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPropertyModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {pSaving
                    ? 'A guardar...'
                    : editingProperty
                      ? 'Guardar Alterações'
                      : 'Adicionar Imóvel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Property Expense Modal (Single & Batch) */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pexp-modal-title"
        >
          <div
            className={`bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full overflow-hidden my-4 ${
              !editingExpense && expenseModalMode === 'batch' ? 'max-w-3xl' : 'max-w-lg'
            }`}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2
                  id="pexp-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  {editingExpense
                    ? 'Editar Custo do Imóvel'
                    : expenseModalMode === 'batch'
                      ? 'Registar Contas do Imóvel em Lote'
                      : 'Registar Custo do Imóvel'}
                </h2>
                {!editingExpense && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {expenseModalMode === 'batch'
                      ? 'Registe renda, prestação, água, luz, gás, telecomunicações e internet de uma só vez'
                      : 'Registe uma conta doméstica, renda ou plano de prestações da casa'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer shrink-0"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingExpense && (
              <div className="px-6 pt-4">
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setExpenseModalMode('single');
                      setEError(null);
                      setESuccessNotice(null);
                    }}
                    className={`py-1.5 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      expenseModalMode === 'single'
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Custo Único / Prestação Casa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpenseModalMode('batch');
                      setEError(null);
                      setESuccessNotice(null);
                    }}
                    className={`py-1.5 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      expenseModalMode === 'batch'
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Contas em Lote (Água, Luz, Gás, Net...)
                  </button>
                </div>
              </div>
            )}

            {!editingExpense && expenseModalMode === 'batch' ? (
              <form
                onSubmit={handleSubmitBatchExpenses}
                className="p-6 space-y-4 max-h-[82vh] overflow-y-auto"
              >
                {eError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                  >
                    {eError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Imóvel *
                    </label>
                    <select
                      required
                      value={ePropertyId}
                      onChange={(e) => setEPropertyId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    >
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({PROPERTY_TYPE_META[p.propertyType].shortLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Preencha apenas as linhas com valor. Linhas em branco são ignoradas ao guardar.
                  </div>
                </div>

                {/* Quick-add category buttons */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Adicionar linha rápida:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PROPERTY_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => addBatchRow(cat)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/60 hover:text-teal-800 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        {PROPERTY_CATEGORY_META[cat].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Multi-row entries */}
                <div className="space-y-2.5">
                  {batchRows.map((row, idx) => {
                    const yearHint = (row.date || getTodayISO()).slice(0, 4);
                    return (
                      <div
                        key={row.rowId}
                        className="p-3 rounded-lg bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              {idx + 1}. Tipo de Custo
                            </label>
                            <select
                              value={row.category}
                              onChange={(e) =>
                                updateBatchRow(row.rowId, {
                                  category: e.target.value as PropertyExpenseCategory,
                                })
                              }
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                            >
                              {PROPERTY_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {PROPERTY_CATEGORY_META[cat].shortLabel}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Descrição
                            </label>
                            <input
                              type="text"
                              value={row.title}
                              onChange={(e) =>
                                updateBatchRow(row.rowId, { title: e.target.value })
                              }
                              placeholder={getBatchPlaceholder(row.category, yearHint)}
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Valor ({currency}) *
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.amount}
                              onChange={(e) =>
                                updateBatchRow(row.rowId, { amount: e.target.value })
                              }
                              placeholder="0.00"
                              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                            />
                          </div>

                          <div className="sm:col-span-3 flex items-end gap-1.5">
                            <div className="flex-1 min-w-0">
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                Data
                              </label>
                              <DateInput
                                value={row.date}
                                onChange={(nextDate) => updateBatchRow(row.rowId, { date: nextDate })}
                                className="w-full px-2 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                              />
                            </div>
                            {batchRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeBatchRow(row.rowId)}
                                className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer shrink-0"
                                aria-label={`Remover linha ${idx + 1}`}
                                title="Remover linha"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <input
                            type="text"
                            value={row.provider}
                            onChange={(e) =>
                              updateBatchRow(row.rowId, { provider: e.target.value })
                            }
                            placeholder="Entidade / Operadora / Senhorio (opcional)"
                            className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                          />
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={row.isPaid}
                              onChange={(e) =>
                                updateBatchRow(row.rowId, { isPaid: e.target.checked })
                              }
                              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-600"
                            />
                            Pago
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Batch Total Strip */}
                <div className="p-3.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-900/60 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                      Total do Lote ({batchSummary.validCount}{' '}
                      {batchSummary.validCount === 1 ? 'despesa' : 'despesas'})
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      Pago: {formatCurrency(batchSummary.paidAmount, currency)} · Pendente:{' '}
                      {formatCurrency(batchSummary.pendingAmount, currency)}
                    </span>
                  </div>
                  <span className="text-lg font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                    {formatCurrency(batchSummary.totalAmount, currency)}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => addBatchRow('other')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Mais Uma Despesa
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setExpenseModalOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={eSaving || batchSummary.validCount === 0}
                      className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {eSaving
                        ? 'A guardar...'
                        : batchSummary.validCount > 1
                          ? `Guardar ${batchSummary.validCount} Despesas`
                          : 'Guardar Despesa'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form
                onSubmit={handleSubmitExpense}
                className="p-6 space-y-4 max-h-[82vh] overflow-y-auto"
              >
                {eError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
                  >
                    {eError}
                  </div>
                )}

                {eSuccessNotice && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300">
                    {eSuccessNotice}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Imóvel *
                    </label>
                    <select
                      required
                      value={ePropertyId}
                      onChange={(e) => setEPropertyId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    >
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({PROPERTY_TYPE_META[p.propertyType].shortLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Tipo de Custo *
                    </label>
                    <select
                      value={eCategory}
                      onChange={(e) => {
                        const next = e.target.value as PropertyExpenseCategory;
                        setECategory(next);
                        if (next === 'mortgage' && !eTotalInstallments) {
                          setETotalInstallments('360');
                          setEIsPaid(false);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    >
                      {PROPERTY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {PROPERTY_CATEGORY_META[cat].label}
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
                      eCategory === 'mortgage'
                        ? 'Ex.: Crédito Habitação CGD'
                        : eCategory === 'rent'
                          ? 'Ex.: Renda Dezembro 2026'
                          : 'Ex.: Fatura Luz EDP / Água EPAL / Fibra NOS'
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {eCategory === 'mortgage'
                        ? 'Banco / Financiadora'
                        : eCategory === 'rent'
                          ? 'Senhorio / Imobiliária'
                          : 'Fornecedor / Operadora'}
                    </label>
                    <input
                      type="text"
                      value={eProvider}
                      onChange={(e) => setEProvider(e.target.value)}
                      placeholder={
                        eCategory === 'mortgage'
                          ? 'Ex.: Millennium BCP / CGD'
                          : eCategory === 'rent'
                            ? 'Ex.: Nome do senhorio'
                            : 'Ex.: EDP / EPAL / Galp / NOS / MEO'
                      }
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {eCategory === 'mortgage'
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

                {/* Mortgage Installment Fields */}
                {eCategory === 'mortgage' && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Condições da Prestação da Casa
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
                          placeholder="Ex.: 360"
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

                    {modalMortgagePreview && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            Total Contrato
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {formatCurrency(modalMortgagePreview.totalContract, currency)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            Já Pago (c/ Entrada)
                          </span>
                          <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(modalMortgagePreview.paidSoFar, currency)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            Em Falta ({modalMortgagePreview.remainingCount}x)
                          </span>
                          <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                            {formatCurrency(modalMortgagePreview.remainingBalance, currency)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {eCategory === 'mortgage' ? 'Data do Contrato *' : 'Data do Custo *'}
                    </label>
                    <DateInput
                      required
                      value={eDate}
                      onChange={setEDate}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {eCategory === 'mortgage' ? 'Próximo Vencimento' : 'Vencimento (opcional)'}
                    </label>
                    <DateInput
                      value={eDueDate}
                      onChange={setEDueDate}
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
                    placeholder="Detalhes adicionais, nº contador, referência multibanco, etc."
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 dark:focus:border-teal-500"
                  />
                </div>

                {!(eCategory === 'mortgage' && Number(eTotalInstallments) > 0) && (
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={eIsPaid}
                      onChange={(e) => setEIsPaid(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-teal-700 focus:ring-teal-600"
                    />
                    Conta já paga / liquidada (desmarque se estiver por pagar)
                  </label>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExpenseModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  {!editingExpense && eCategory !== 'mortgage' && (
                    <button
                      type="button"
                      disabled={eSaving}
                      onClick={() => void submitSingleExpense(true)}
                      className="px-3.5 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-lg disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      Guardar e Adicionar Outro
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={eSaving}
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {eSaving
                      ? 'A guardar...'
                      : editingExpense
                        ? 'Guardar Alterações'
                        : 'Registar Custo'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Abate Mortgage Modal */}
      {abatingExpense && abatingMetrics && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prop-abate-modal-title"
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="prop-abate-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Abater Prestações da Casa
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
                  {propertyById.get(abatingExpense.propertyId)?.name ?? 'Imóvel'} ·{' '}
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
