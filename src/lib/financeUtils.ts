import {
  CONTRACT_PERIOD_META,
  type CurrencyCode,
  type Obligation,
  type PayoffStrategy,
  type Property,
  type PropertyExpense,
  type Vehicle,
  type VehicleExpense,
} from '../types/finance';

export function emailToDocId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .slice(0, 128);
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function addMonthsISO(baseISO: string, monthsToAdd: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const targetMonth = m - 1 + monthsToAdd;
  const firstOfTarget = new Date(y, targetMonth, 1);
  const lastDayOfTarget = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0,
  ).getDate();
  const clampedDay = Math.min(d, lastDayOfTarget);
  const result = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth(),
    clampedDay,
  );
  const yy = result.getFullYear();
  const mm = String(result.getMonth() + 1).padStart(2, '0');
  const dd = String(result.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function daysUntilDate(targetISO: string, referenceISO = getTodayISO()): number {
  const [ty, tm, td] = targetISO.split('-').map(Number);
  const [ry, rm, rd] = referenceISO.split('-').map(Number);
  const tUtc = Date.UTC(ty, tm - 1, td);
  const rUtc = Date.UTC(ry, rm - 1, rd);
  return Math.round((tUtc - rUtc) / (1000 * 60 * 60 * 24));
}

export function formatCurrency(value: number, currency: CurrencyCode = 'EUR'): string {
  const locale = currency === 'BRL' ? 'pt-BR' : currency === 'USD' ? 'en-US' : 'pt-PT';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function getRecurringContractTotal(
  ob: Pick<Obligation, 'kind' | 'installmentAmount' | 'contractPeriod' | 'totalAmount'>,
): number {
  if (ob.kind !== 'recurring') return ob.totalAmount;
  if (ob.totalAmount > 0) return ob.totalAmount;
  const months = CONTRACT_PERIOD_META[ob.contractPeriod ?? 'monthly']?.months ?? 1;
  return Math.round(ob.installmentAmount * months * 100) / 100;
}

export interface VehicleExpenseMetrics {
  isPlan: boolean;
  downPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingCount: number;
  paidAmount: number;
  pendingAmount: number;
  totalAmount: number;
  progressPct: number;
}

export function getVehicleExpenseMetrics(exp: VehicleExpense): VehicleExpenseMetrics {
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

export interface VehicleOverviewRow {
  vehicle: Vehicle;
  total: number;
  paid: number;
  pending: number;
  count: number;
}

export interface VehicleOverviewSummary {
  totalAll: number;
  totalPaid: number;
  totalPending: number;
  pendingCount: number;
  monthlyInstallmentCommitment: number;
  currentMonthSpent: number;
  fuelAndTolls: number;
  maintenanceAndLegal: number;
  installmentsAndOther: number;
  perVehicle: VehicleOverviewRow[];
}

export function computeVehicleOverviewSummary(
  vehicles: Vehicle[],
  expenses: VehicleExpense[],
  referenceMonthPrefix = getTodayISO().slice(0, 7),
): VehicleOverviewSummary {
  let totalAll = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let pendingCount = 0;
  let monthlyInstallmentCommitment = 0;
  let currentMonthRegular = 0;
  let fuelAndTolls = 0;
  let maintenanceAndLegal = 0;
  let installmentsAndOther = 0;

  const perVehicleMap = new Map<string, { total: number; paid: number; pending: number; count: number }>();

  for (const exp of expenses) {
    const m = getVehicleExpenseMetrics(exp);
    totalAll += m.totalAmount;
    totalPaid += m.paidAmount;
    totalPending += m.pendingAmount;

    if (m.isPlan ? m.remainingCount > 0 : !exp.isPaid) {
      pendingCount += 1;
    }

    if (exp.category === 'installment') {
      if (m.isPlan ? m.remainingCount > 0 : !exp.isPaid) {
        monthlyInstallmentCommitment += exp.amount;
      }
    } else if (exp.date && exp.date.startsWith(referenceMonthPrefix)) {
      currentMonthRegular += m.totalAmount;
    }

    if (exp.category === 'fuel' || exp.category === 'tolls') {
      fuelAndTolls += m.totalAmount;
    } else if (
      exp.category === 'iuc' ||
      exp.category === 'inspection' ||
      exp.category === 'insurance' ||
      exp.category === 'workshop'
    ) {
      maintenanceAndLegal += m.totalAmount;
    } else {
      installmentsAndOther += m.totalAmount;
    }

    const cur = perVehicleMap.get(exp.vehicleId) ?? { total: 0, paid: 0, pending: 0, count: 0 };
    cur.total += m.totalAmount;
    cur.paid += m.paidAmount;
    cur.pending += m.pendingAmount;
    cur.count += 1;
    perVehicleMap.set(exp.vehicleId, cur);
  }

  const perVehicle: VehicleOverviewRow[] = vehicles
    .map((vehicle) => {
      const stats = perVehicleMap.get(vehicle.id) ?? { total: 0, paid: 0, pending: 0, count: 0 };
      return {
        vehicle,
        ...stats,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    totalAll: Math.round(totalAll * 100) / 100,
    totalPaid: Math.round(totalPaid * 100) / 100,
    totalPending: Math.round(totalPending * 100) / 100,
    pendingCount,
    monthlyInstallmentCommitment: Math.round(monthlyInstallmentCommitment * 100) / 100,
    currentMonthSpent: Math.round((currentMonthRegular + monthlyInstallmentCommitment) * 100) / 100,
    fuelAndTolls: Math.round(fuelAndTolls * 100) / 100,
    maintenanceAndLegal: Math.round(maintenanceAndLegal * 100) / 100,
    installmentsAndOther: Math.round(installmentsAndOther * 100) / 100,
    perVehicle,
  };
}

export interface PropertyExpenseMetrics {
  isPlan: boolean;
  downPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingCount: number;
  paidAmount: number;
  pendingAmount: number;
  totalAmount: number;
  progressPct: number;
}

export function getPropertyExpenseMetrics(exp: PropertyExpense): PropertyExpenseMetrics {
  const totalInstallments = exp.category === 'mortgage' ? exp.totalInstallments || 0 : 0;
  const downPayment = exp.category === 'mortgage' ? exp.downPayment || 0 : 0;
  const paidInstallments = exp.category === 'mortgage' ? exp.paidInstallments || 0 : 0;

  if (exp.category === 'mortgage' && totalInstallments > 0) {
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

export interface PropertyOverviewRow {
  property: Property;
  total: number;
  paid: number;
  pending: number;
  count: number;
}

export interface PropertyOverviewSummary {
  totalAll: number;
  totalPaid: number;
  totalPending: number;
  pendingCount: number;
  monthlyMortgageCommitment: number;
  currentMonthSpent: number;
  housingCore: number; // rent + mortgage + condo
  utilities: number; // water + electricity + gas
  telecomAndInternet: number; // telecom + internet
  maintenanceAndOther: number; // maintenance + other
  perProperty: PropertyOverviewRow[];
}

export function computePropertyOverviewSummary(
  properties: Property[],
  expenses: PropertyExpense[],
  referenceMonthPrefix = getTodayISO().slice(0, 7),
): PropertyOverviewSummary {
  let totalAll = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let pendingCount = 0;
  let monthlyMortgageCommitment = 0;
  let currentMonthRegular = 0;
  let housingCore = 0;
  let utilities = 0;
  let telecomAndInternet = 0;
  let maintenanceAndOther = 0;

  const perPropertyMap = new Map<
    string,
    { total: number; paid: number; pending: number; count: number }
  >();

  for (const exp of expenses) {
    const m = getPropertyExpenseMetrics(exp);
    totalAll += m.totalAmount;
    totalPaid += m.paidAmount;
    totalPending += m.pendingAmount;

    if (m.isPlan ? m.remainingCount > 0 : !exp.isPaid) {
      pendingCount += 1;
    }

    if (exp.category === 'mortgage') {
      if (m.isPlan ? m.remainingCount > 0 : !exp.isPaid) {
        monthlyMortgageCommitment += exp.amount;
      }
    } else if (exp.date && exp.date.startsWith(referenceMonthPrefix)) {
      currentMonthRegular += m.totalAmount;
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
    } else {
      maintenanceAndOther += m.totalAmount;
    }

    const cur = perPropertyMap.get(exp.propertyId) ?? { total: 0, paid: 0, pending: 0, count: 0 };
    cur.total += m.totalAmount;
    cur.paid += m.paidAmount;
    cur.pending += m.pendingAmount;
    cur.count += 1;
    perPropertyMap.set(exp.propertyId, cur);
  }

  const perProperty: PropertyOverviewRow[] = properties
    .map((property) => {
      const stats = perPropertyMap.get(property.id) ?? { total: 0, paid: 0, pending: 0, count: 0 };
      return {
        property,
        ...stats,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    totalAll: Math.round(totalAll * 100) / 100,
    totalPaid: Math.round(totalPaid * 100) / 100,
    totalPending: Math.round(totalPending * 100) / 100,
    pendingCount,
    monthlyMortgageCommitment: Math.round(monthlyMortgageCommitment * 100) / 100,
    currentMonthSpent: Math.round((currentMonthRegular + monthlyMortgageCommitment) * 100) / 100,
    housingCore: Math.round(housingCore * 100) / 100,
    utilities: Math.round(utilities * 100) / 100,
    telecomAndInternet: Math.round(telecomAndInternet * 100) / 100,
    maintenanceAndOther: Math.round(maintenanceAndOther * 100) / 100,
    perProperty,
  };
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export type UrgencyTier = 'overdue' | 'due_today' | 'due_soon' | 'on_track' | 'paused' | 'paid_off';

export interface ObligationUrgency {
  tier: UrgencyTier;
  daysDelta: number;
  label: string;
}

export function getObligationUrgency(
  obligation: Obligation,
  fallbackAlertDays = 5,
): ObligationUrgency {
  if (obligation.status === 'paid_off') {
    return { tier: 'paid_off', daysDelta: 0, label: 'Quitado' };
  }
  if (obligation.status === 'paused') {
    return { tier: 'paused', daysDelta: 0, label: 'Pausado' };
  }

  const days = daysUntilDate(obligation.nextDueDate);
  const threshold = obligation.alertDaysBefore ?? fallbackAlertDays;

  if (days < 0) {
    const absDays = Math.abs(days);
    return {
      tier: 'overdue',
      daysDelta: days,
      label: absDays === 1 ? 'Atrasado 1 dia' : `Atrasado ${absDays} dias`,
    };
  }
  if (days === 0) {
    return { tier: 'due_today', daysDelta: 0, label: 'Vence hoje' };
  }
  if (days <= threshold) {
    return {
      tier: 'due_soon',
      daysDelta: days,
      label: days === 1 ? 'Vence amanhã' : `Vence em ${days} dias`,
    };
  }
  return {
    tier: 'on_track',
    daysDelta: days,
    label: `Em ${days} dias`,
  };
}

export interface MonthAllocationItem {
  obligationId: string;
  title: string;
  category: Obligation['category'];
  kind: Obligation['kind'];
  minimumPayment: number;
  extraAllocated: number;
  totalAllocated: number;
  remainingAfter: number;
  interestRateMonthly: number;
  nextDueDate: string;
}

export interface PayoffMonthStep {
  monthIndex: number;
  monthLabel: string;
  totalPaid: number;
  interestPaid: number;
  principalPaid: number;
  endingDebtBalance: number;
  paidOffTitles: string[];
}

export interface PaymentPlanSimulation {
  activeRecurringTotal: number;
  minimumDebtTotal: number;
  requiredMonthlyMinimum: number;
  monthlyBudget: number;
  surplusAvailable: number;
  budgetDeficit: number;
  totalDebtBalance: number;
  monthsToDebtFree: number | null;
  debtFreeLabel: string;
  totalInterestProjected: number;
  estimatedInterestSaved: number;
  currentMonthAllocations: MonthAllocationItem[];
  schedule: PayoffMonthStep[];
}

interface SimDebt {
  id: string;
  title: string;
  category: Obligation['category'];
  kind: Obligation['kind'];
  balance: number;
  minPayment: number;
  monthlyRate: number;
  nextDueDate: string;
}

function sortDebtsByStrategy(debts: SimDebt[], strategy: PayoffStrategy): SimDebt[] {
  return [...debts].sort((a, b) => {
    if (strategy === 'avalanche') {
      if (b.monthlyRate !== a.monthlyRate) return b.monthlyRate - a.monthlyRate;
      return a.balance - b.balance;
    }
    if (strategy === 'snowball') {
      if (a.balance !== b.balance) return a.balance - b.balance;
      return b.monthlyRate - a.monthlyRate;
    }
    // due_date
    if (a.nextDueDate !== b.nextDueDate) return a.nextDueDate.localeCompare(b.nextDueDate);
    return b.monthlyRate - a.monthlyRate;
  });
}

function runDebtTimeline(
  initialDebts: SimDebt[],
  debtBudget: number,
  strategy: PayoffStrategy,
  maxMonths = 120,
): { months: number | null; totalInterest: number; schedule: PayoffMonthStep[]; firstMonthExtras: Record<string, number> } {
  const debts = initialDebts.map((d) => ({ ...d }));
  const schedule: PayoffMonthStep[] = [];
  const firstMonthExtras: Record<string, number> = {};
  let totalInterest = 0;
  const start = new Date();

  for (let m = 1; m <= maxMonths; m++) {
    const active = debts.filter((d) => d.balance > 0.01);
    if (active.length === 0) {
      return { months: m - 1, totalInterest, schedule, firstMonthExtras };
    }

    let monthInterest = 0;
    for (const d of active) {
      const interest = d.balance * (d.monthlyRate / 100);
      d.balance += interest;
      monthInterest += interest;
    }
    totalInterest += monthInterest;

    const minSum = active.reduce((acc, d) => acc + Math.min(d.balance, d.minPayment), 0);
    const effectiveBudget = Math.max(debtBudget, minSum);
    let remainingPool = effectiveBudget;
    let monthTotalPaid = 0;
    const paidOffTitles: string[] = [];

    // Step 1: Pay minimum/scheduled on every active debt
    const minPaidMap: Record<string, number> = {};
    for (const d of active) {
      const pay = Math.min(d.balance, d.minPayment, remainingPool);
      d.balance -= pay;
      remainingPool -= pay;
      monthTotalPaid += pay;
      minPaidMap[d.id] = pay;
    }

    // Step 2: Apply surplus to prioritized debts according to strategy
    const ordered = sortDebtsByStrategy(
      active.filter((d) => d.balance > 0.01),
      strategy,
    );
    for (const d of ordered) {
      if (remainingPool <= 0.01) break;
      const extra = Math.min(d.balance, remainingPool);
      d.balance -= extra;
      remainingPool -= extra;
      monthTotalPaid += extra;
      if (m === 1) {
        firstMonthExtras[d.id] = (firstMonthExtras[d.id] ?? 0) + extra;
      }
    }

    for (const d of active) {
      if (d.balance <= 0.01) {
        d.balance = 0;
        paidOffTitles.push(d.title);
      }
    }

    const endingBalance = debts.reduce((acc, d) => acc + d.balance, 0);
    const monthDate = new Date(start.getFullYear(), start.getMonth() + m - 1, 1);
    const monthLabel = new Intl.DateTimeFormat('pt-PT', {
      month: 'short',
      year: 'numeric',
    }).format(monthDate);

    if (schedule.length < 36) {
      schedule.push({
        monthIndex: m,
        monthLabel,
        totalPaid: monthTotalPaid,
        interestPaid: monthInterest,
        principalPaid: Math.max(0, monthTotalPaid - monthInterest),
        endingDebtBalance: endingBalance,
        paidOffTitles,
      });
    }

    if (endingBalance <= 0.01) {
      return { months: m, totalInterest, schedule, firstMonthExtras };
    }
  }

  return { months: null, totalInterest, schedule, firstMonthExtras };
}

export function computePaymentPlan(
  obligations: Obligation[],
  monthlyBudget: number,
  strategy: PayoffStrategy,
): PaymentPlanSimulation {
  const active = obligations.filter((o) => o.status === 'active');
  const recurring = active.filter((o) => o.kind === 'recurring');
  const finiteDebts = active.filter((o) => o.kind !== 'recurring' && o.remainingAmount > 0);

  const activeRecurringTotal = recurring.reduce((s, o) => s + o.installmentAmount, 0);
  const minimumDebtTotal = finiteDebts.reduce(
    (s, o) => s + Math.min(o.remainingAmount, o.installmentAmount),
    0,
  );
  const requiredMonthlyMinimum = activeRecurringTotal + minimumDebtTotal;
  const totalDebtBalance = finiteDebts.reduce((s, o) => s + o.remainingAmount, 0);

  const surplusAvailable = Math.max(0, monthlyBudget - requiredMonthlyMinimum);
  const budgetDeficit = Math.max(0, requiredMonthlyMinimum - monthlyBudget);

  const simDebts: SimDebt[] = finiteDebts.map((o) => ({
    id: o.id,
    title: o.title,
    category: o.category,
    kind: o.kind,
    balance: o.remainingAmount,
    minPayment: o.installmentAmount,
    monthlyRate: o.interestRateMonthly,
    nextDueDate: o.nextDueDate,
  }));

  const debtBudget = Math.max(0, monthlyBudget - activeRecurringTotal);
  const accelerated = runDebtTimeline(simDebts, debtBudget, strategy);
  const baseline = runDebtTimeline(simDebts, minimumDebtTotal, 'due_date');

  const estimatedInterestSaved = Math.max(
    0,
    baseline.totalInterest - accelerated.totalInterest,
  );

  let debtFreeLabel = 'Sem dívidas ativas';
  if (finiteDebts.length > 0) {
    if (accelerated.months === null) {
      debtFreeLabel = 'Mais de 10 anos';
    } else {
      const target = new Date();
      target.setMonth(target.getMonth() + Math.max(0, accelerated.months - 1));
      debtFreeLabel = new Intl.DateTimeFormat('pt-PT', {
        month: 'long',
        year: 'numeric',
      }).format(target);
    }
  }

  const currentMonthAllocations: MonthAllocationItem[] = [
    ...recurring.map((o) => ({
      obligationId: o.id,
      title: o.title,
      category: o.category,
      kind: o.kind,
      minimumPayment: o.installmentAmount,
      extraAllocated: 0,
      totalAllocated: o.installmentAmount,
      remainingAfter: 0,
      interestRateMonthly: o.interestRateMonthly,
      nextDueDate: o.nextDueDate,
    })),
    ...sortDebtsByStrategy(simDebts, strategy).map((d) => {
      const minPay = Math.min(d.balance, d.minPayment);
      const extra = accelerated.firstMonthExtras[d.id] ?? 0;
      const totalAllocated = Math.min(d.balance, minPay + extra);
      return {
        obligationId: d.id,
        title: d.title,
        category: d.category,
        kind: d.kind,
        minimumPayment: minPay,
        extraAllocated: extra,
        totalAllocated,
        remainingAfter: Math.max(0, d.balance - totalAllocated),
        interestRateMonthly: d.monthlyRate,
        nextDueDate: d.nextDueDate,
      };
    }),
  ];

  return {
    activeRecurringTotal,
    minimumDebtTotal,
    requiredMonthlyMinimum,
    monthlyBudget,
    surplusAvailable,
    budgetDeficit,
    totalDebtBalance,
    monthsToDebtFree: finiteDebts.length === 0 ? 0 : accelerated.months,
    debtFreeLabel,
    totalInterestProjected: accelerated.totalInterest,
    estimatedInterestSaved,
    currentMonthAllocations,
    schedule: accelerated.schedule,
  };
}

export function buildSampleObligations(ownerId: string): Omit<Obligation, 'id' | 'createdAt' | 'updatedAt'>[] {
  const today = getTodayISO();
  return [
    {
      ownerId,
      title: 'Cartão Visa Gold',
      provider: 'Millennium BCP',
      category: 'cards',
      kind: 'card_debt',
      installmentAmount: 145,
      downPayment: 0,
      totalAmount: 1850,
      remainingAmount: 1420,
      totalInstallments: 0,
      paidInstallments: 3,
      interestRateMonthly: 1.9,
      startDate: addMonthsISO(today, -3),
      nextDueDate: addDaysISO(today, 2),
      contractPeriod: 'monthly',
      contractEndDate: '',
      autoRenew: false,
      alertDaysBefore: 5,
      status: 'active',
      notes: 'Fatura parcelada e saldo rotativo a amortizar com prioridade.',
    },
    {
      ownerId,
      title: 'Cartão Universo 12x',
      provider: 'Banco CTT / Universo',
      category: 'cards',
      kind: 'installment',
      installmentAmount: 78.5,
      downPayment: 0,
      totalAmount: 942,
      remainingAmount: 549.5,
      totalInstallments: 12,
      paidInstallments: 5,
      interestRateMonthly: 0.8,
      startDate: addMonthsISO(today, -5),
      nextDueDate: addDaysISO(today, 9),
      contractPeriod: 'monthly',
      contractEndDate: '',
      autoRenew: false,
      alertDaysBefore: 5,
      status: 'active',
      notes: 'Compra de eletrodoméstico parcelada no cartão.',
    },
    {
      ownerId,
      title: 'Mensalidade Ginásio Premium',
      provider: 'Solinca Health & Fitness',
      category: 'gym',
      kind: 'recurring',
      installmentAmount: 49.9,
      downPayment: 0,
      totalAmount: 598.8,
      remainingAmount: 0,
      totalInstallments: 0,
      paidInstallments: 8,
      interestRateMonthly: 0,
      startDate: addMonthsISO(today, -8),
      nextDueDate: addDaysISO(today, -1),
      contractPeriod: 'annual',
      contractEndDate: addMonthsISO(today, 4),
      autoRenew: true,
      alertDaysBefore: 5,
      status: 'active',
      notes: 'Débito mensal de acesso livre + aulas de grupo.',
    },
    {
      ownerId,
      title: 'Pacote Fibra 1Gbps + Telemóvel',
      provider: 'NOS Telecomunicações',
      category: 'telecom',
      kind: 'recurring',
      installmentAmount: 62.4,
      downPayment: 0,
      totalAmount: 374.4,
      remainingAmount: 0,
      totalInstallments: 0,
      paidInstallments: 11,
      interestRateMonthly: 0,
      startDate: addMonthsISO(today, -5),
      nextDueDate: addDaysISO(today, 4),
      contractPeriod: 'semiannual',
      contractEndDate: addMonthsISO(today, 1),
      autoRenew: true,
      alertDaysBefore: 5,
      status: 'active',
      notes: 'Internet casa, TV e dois cartões móveis.',
    },
    {
      ownerId,
      title: 'Financiamento Portátil Trabalho',
      provider: 'Cofidis Portugal',
      category: 'financing',
      kind: 'installment',
      installmentAmount: 95,
      downPayment: 0,
      totalAmount: 1710,
      remainingAmount: 760,
      totalInstallments: 18,
      paidInstallments: 10,
      interestRateMonthly: 1.1,
      startDate: addMonthsISO(today, -10),
      nextDueDate: addDaysISO(today, 14),
      contractPeriod: 'monthly',
      contractEndDate: '',
      autoRenew: false,
      alertDaysBefore: 7,
      status: 'active',
      notes: 'Prestação mensal fixa até agosto.',
    },
    {
      ownerId,
      title: 'Seguro Automóvel Anual (4x)',
      provider: 'Fidelidade Seguros',
      category: 'other',
      kind: 'installment',
      installmentAmount: 112,
      downPayment: 0,
      totalAmount: 448,
      remainingAmount: 224,
      totalInstallments: 4,
      paidInstallments: 2,
      interestRateMonthly: 0,
      startDate: addMonthsISO(today, -2),
      nextDueDate: addDaysISO(today, 21),
      contractPeriod: 'monthly',
      contractEndDate: '',
      autoRenew: false,
      alertDaysBefore: 7,
      status: 'active',
      notes: 'Pagamento trimestral em 4 prestações sem juros.',
    },
  ];
}
