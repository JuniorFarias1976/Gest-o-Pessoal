import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';

export const appConfig = pgTable('app_config', {
  id: text('id').primaryKey(),
  appName: text('app_name').notNull(),
  appSubtitle: text('app_subtitle').notNull(),
  environmentTheme: text('environment_theme').notNull().default('executive'),
  defaultCurrency: text('default_currency').notNull().default('EUR'),
  defaultAlertDays: integer('default_alert_days').notNull().default(5),
  defaultPayoffStrategy: text('default_payoff_strategy').notNull().default('avalanche'),
  defaultMonthlyBudget: doublePrecision('default_monthly_budget').notNull().default(850),
  allowSampleDataButton: boolean('allow_sample_data_button').notNull().default(true),
  enabledCategories: jsonb('enabled_categories').$type<string[]>().notNull(),
  maintenanceNotice: text('maintenance_notice').notNull().default(''),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().default(''),
  username: text('username').notNull(),
  usernameLower: text('username_lower').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('user'),
  isActive: boolean('is_active').notNull().default(true),
  passwordSalt: text('password_salt').notNull(),
  passwordHash: text('password_hash').notNull(),
  tokenVersion: integer('token_version').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const userSettings = pgTable('user_settings', {
  ownerId: text('owner_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  monthlyBudget: doublePrecision('monthly_budget').notNull().default(850),
  payoffStrategy: text('payoff_strategy').notNull().default('avalanche'),
  defaultAlertDays: integer('default_alert_days').notNull().default(5),
  currency: text('currency').notNull().default('EUR'),
  updatedAt: text('updated_at').notNull(),
});

export const obligations = pgTable(
  'obligations',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    provider: text('provider').notNull().default(''),
    category: text('category').notNull().default('cards'),
    kind: text('kind').notNull().default('installment'),
    installmentAmount: doublePrecision('installment_amount').notNull(),
    totalAmount: doublePrecision('total_amount').notNull().default(0),
    remainingAmount: doublePrecision('remaining_amount').notNull().default(0),
    totalInstallments: integer('total_installments').notNull().default(0),
    paidInstallments: integer('paid_installments').notNull().default(0),
    interestRateMonthly: doublePrecision('interest_rate_monthly').notNull().default(0),
    nextDueDate: text('next_due_date').notNull(),
    alertDaysBefore: integer('alert_days_before').notNull().default(5),
    status: text('status').notNull().default('active'),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('obligations_owner_idx').on(table.ownerId)],
);

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    obligationId: text('obligation_id').notNull(),
    obligationTitle: text('obligation_title').notNull(),
    category: text('category').notNull().default('other'),
    amount: doublePrecision('amount').notNull(),
    paidDate: text('paid_date').notNull(),
    installmentNumber: integer('installment_number').notNull().default(0),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('payments_owner_idx').on(table.ownerId)],
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    plate: text('plate').notNull().default(''),
    year: integer('year').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('vehicles_owner_idx').on(table.ownerId)],
);

export const vehicleExpenses = pgTable(
  'vehicle_expenses',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    vehicleId: text('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    category: text('category').notNull().default('other'),
    title: text('title').notNull(),
    provider: text('provider').notNull().default(''),
    amount: doublePrecision('amount').notNull(),
    date: text('date').notNull(),
    dueDate: text('due_date').notNull().default(''),
    isPaid: boolean('is_paid').notNull().default(true),
    odometerKm: integer('odometer_km').notNull().default(0),
    downPayment: doublePrecision('down_payment').notNull().default(0),
    totalInstallments: integer('total_installments').notNull().default(0),
    paidInstallments: integer('paid_installments').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('vehicle_expenses_owner_idx').on(table.ownerId),
    index('vehicle_expenses_vehicle_idx').on(table.vehicleId),
  ],
);

export const usersRelations = relations(users, ({ one, many }) => ({
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.ownerId],
  }),
  obligations: many(obligations),
  payments: many(payments),
  vehicles: many(vehicles),
  vehicleExpenses: many(vehicleExpenses),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  owner: one(users, {
    fields: [vehicles.ownerId],
    references: [users.id],
  }),
  expenses: many(vehicleExpenses),
}));

export const vehicleExpensesRelations = relations(vehicleExpenses, ({ one }) => ({
  owner: one(users, {
    fields: [vehicleExpenses.ownerId],
    references: [users.id],
  }),
  vehicle: one(vehicles, {
    fields: [vehicleExpenses.vehicleId],
    references: [vehicles.id],
  }),
}));
