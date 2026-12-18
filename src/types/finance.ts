export type ObligationCategory = 'cards' | 'gym' | 'telecom' | 'financing' | 'other';
export type ObligationKind = 'installment' | 'card_debt' | 'recurring';
export type ObligationStatus = 'active' | 'paid_off' | 'paused';
export type PayoffStrategy = 'avalanche' | 'snowball' | 'due_date';
export type CurrencyCode = 'EUR' | 'BRL' | 'USD';
export type UserRole = 'user' | 'admin';
export type EnvironmentTheme = 'classic' | 'executive';
export type ContractPeriod = 'monthly' | 'quarterly' | 'semiannual' | 'annual';

export const BLUEPRINT_LIMITS = {
  TITLE_MAX: 100,
  PROVIDER_MAX: 80,
  NOTES_MAX: 300,
  PAYMENT_NOTE_MAX: 200,
  APP_NAME_MAX: 60,
  APP_SUBTITLE_MAX: 140,
  NOTICE_MAX: 240,
  USERNAME_MAX: 40,
  DISPLAY_NAME_MAX: 80,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  MAX_INSTALLMENTS: 600,
  MAX_ALERT_DAYS: 60,
  MAX_INTEREST: 100,
  MAX_BUDGET: 10000000,
} as const;

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppConfig {
  appName: string;
  appSubtitle: string;
  environmentTheme: EnvironmentTheme;
  defaultCurrency: CurrencyCode;
  defaultAlertDays: number;
  defaultPayoffStrategy: PayoffStrategy;
  defaultMonthlyBudget: number;
  allowSampleDataButton: boolean;
  enabledCategories: ObligationCategory[];
  maintenanceNotice: string;
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  appName: 'Gestão Pessoal',
  appSubtitle: 'Gestão de Prestações, Dívidas de Cartões e Plano de Pagamentos',
  environmentTheme: 'executive',
  defaultCurrency: 'EUR',
  defaultAlertDays: 5,
  defaultPayoffStrategy: 'avalanche',
  defaultMonthlyBudget: 850,
  allowSampleDataButton: true,
  enabledCategories: ['cards', 'financing', 'gym', 'telecom', 'other'],
  maintenanceNotice: '',
};

export interface UserPlanSettings {
  ownerId: string;
  monthlyBudget: number;
  payoffStrategy: PayoffStrategy;
  defaultAlertDays: number;
  currency: CurrencyCode;
  updatedAt?: string;
}

export interface Obligation {
  id: string;
  ownerId: string;
  title: string;
  provider: string;
  category: ObligationCategory;
  kind: ObligationKind;
  installmentAmount: number;
  downPayment: number;
  totalAmount: number;
  remainingAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  interestRateMonthly: number;
  startDate: string; // YYYY-MM-DD or ''
  nextDueDate: string; // YYYY-MM-DD
  contractPeriod: ContractPeriod;
  contractEndDate: string; // YYYY-MM-DD or ''
  autoRenew: boolean;
  alertDaysBefore: number;
  status: ObligationStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  obligationId: string;
  obligationTitle: string;
  category: ObligationCategory;
  amount: number;
  paidDate: string; // YYYY-MM-DD
  installmentNumber: number;
  note: string;
  createdAt?: string;
}

export const CATEGORY_META: Record<
  ObligationCategory,
  { label: string; shortLabel: string; description: string }
> = {
  cards: {
    label: 'Cartões e Prestações de Cartão',
    shortLabel: 'Cartões',
    description: 'Dívidas de cartão de crédito, faturas parceladas e rotativo',
  },
  financing: {
    label: 'Finanças e Parcelamentos',
    shortLabel: 'Financiamentos',
    description: 'Empréstimos, compras em prestações e créditos pessoais',
  },
  gym: {
    label: 'Ginásio e Fitness',
    shortLabel: 'Ginásio',
    description: 'Mensalidades de ginásio, planos anuais parcelados e treino',
  },
  telecom: {
    label: 'Telecomunicações',
    shortLabel: 'Telecomunicações',
    description: 'Internet fibra, telemóvel, TV por cabo e pacotes',
  },
  other: {
    label: 'Outros Serviços',
    shortLabel: 'Outros',
    description: 'Seguros, utilidades, educação e compromissos diversos',
  },
};

export const KIND_META: Record<ObligationKind, { label: string; helper: string }> = {
  installment: {
    label: 'Prestação Parcelada',
    helper: 'Número fixo de parcelas mensais com término definido',
  },
  card_debt: {
    label: 'Dívida de Cartão',
    helper: 'Saldo devedor com juros mensais e amortização flexível',
  },
  recurring: {
    label: 'Mensalidade Fixa',
    helper: 'Serviço recorrente com duração de contrato e renovação',
  },
};

export const CONTRACT_PERIOD_META: Record<
  ContractPeriod,
  { label: string; shortLabel: string; months: number }
> = {
  monthly: { label: 'Mensal (1 mês)', shortLabel: 'Mensal', months: 1 },
  quarterly: { label: 'Trimestral (3 meses)', shortLabel: 'Trimestral', months: 3 },
  semiannual: { label: 'Semestral (6 meses)', shortLabel: 'Semestral', months: 6 },
  annual: { label: 'Anual (12 meses)', shortLabel: 'Anual', months: 12 },
};

export const STRATEGY_META: Record<
  PayoffStrategy,
  { label: string; subtitle: string; detail: string }
> = {
  avalanche: {
    label: 'Avalanche (Menor Juro Total)',
    subtitle: 'Prioriza cartões e dívidas com maior taxa de juro mensal',
    detail: 'Reduz ao máximo os juros pagos ao longo do tempo mantendo as restantes em dia.',
  },
  snowball: {
    label: 'Bola de Neve (Vitórias Rápidas)',
    subtitle: 'Prioriza os menores saldos devedores primeiro',
    detail: 'Elimina compromissos menores rapidamente para libertar fluxo de caixa mensal.',
  },
  due_date: {
    label: 'Vencimento Prioritário',
    subtitle: 'Prioriza as datas de vencimento mais próximas',
    detail: 'Garante zero atrasos em contas essenciais como ginásio, telecomunicações e faturas.',
  },
};

export type VehicleExpenseCategory =
  | 'iuc'
  | 'inspection'
  | 'insurance'
  | 'installment'
  | 'workshop'
  | 'fuel'
  | 'tolls'
  | 'other';

export interface Vehicle {
  id: string;
  ownerId: string;
  name: string;
  plate: string;
  year: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VehicleExpense {
  id: string;
  ownerId: string;
  vehicleId: string;
  category: VehicleExpenseCategory;
  title: string;
  provider: string;
  amount: number;
  date: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD or ''
  isPaid: boolean;
  odometerKm: number;
  downPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export const VEHICLE_CATEGORY_META: Record<
  VehicleExpenseCategory,
  { label: string; shortLabel: string }
> = {
  iuc: { label: 'IUC (Imposto de Circulação)', shortLabel: 'IUC' },
  inspection: { label: 'Inspeção Periódica', shortLabel: 'Inspeção' },
  insurance: { label: 'Seguros Automóveis', shortLabel: 'Seguros' },
  installment: { label: 'Prestações da Compra', shortLabel: 'Prestações' },
  workshop: { label: 'Oficinas e Manutenção', shortLabel: 'Oficinas' },
  fuel: { label: 'Combustíveis', shortLabel: 'Combustíveis' },
  tolls: { label: 'Portagens / Via Verde', shortLabel: 'Portagens' },
  other: { label: 'Outros Gastos', shortLabel: 'Outros' },
};

export type PropertyType = 'own' | 'rented' | 'other';

export type PropertyExpenseCategory =
  | 'rent'
  | 'mortgage'
  | 'condo'
  | 'water'
  | 'electricity'
  | 'gas'
  | 'telecom'
  | 'internet'
  | 'maintenance'
  | 'other';

export interface Property {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  propertyType: PropertyType;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PropertyExpense {
  id: string;
  ownerId: string;
  propertyId: string;
  category: PropertyExpenseCategory;
  title: string;
  provider: string;
  amount: number;
  date: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD or ''
  isPaid: boolean;
  downPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export const PROPERTY_TYPE_META: Record<PropertyType, { label: string; shortLabel: string }> = {
  own: { label: 'Imóvel Próprio', shortLabel: 'Próprio' },
  rented: { label: 'Imóvel Arrendado', shortLabel: 'Arrendado' },
  other: { label: 'Outro Imóvel', shortLabel: 'Outro' },
};

export const PROPERTY_CATEGORY_META: Record<
  PropertyExpenseCategory,
  { label: string; shortLabel: string }
> = {
  rent: { label: 'Renda (Aluguer)', shortLabel: 'Renda' },
  mortgage: { label: 'Prestação da Casa', shortLabel: 'Prestação' },
  condo: { label: 'Condomínio, IMI e Seguros', shortLabel: 'Condomínio/IMI' },
  water: { label: 'Água e Saneamento', shortLabel: 'Água' },
  electricity: { label: 'Luz (Eletricidade)', shortLabel: 'Luz' },
  gas: { label: 'Gás', shortLabel: 'Gás' },
  telecom: { label: 'Telecomunicações', shortLabel: 'Telecomunicações' },
  internet: { label: 'Internet / Fibra', shortLabel: 'Internet' },
  maintenance: { label: 'Manutenção e Obras', shortLabel: 'Manutenção' },
  other: { label: 'Outros Custos do Imóvel', shortLabel: 'Outros' },
};
