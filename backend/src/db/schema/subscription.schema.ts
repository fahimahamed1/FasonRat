import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema.js';

export const subscriptionSettings = sqliteTable('subscription_settings', {
  id: integer('id').primaryKey(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  monthlyPriceCents: integer('monthly_price_cents').notNull().default(200),
  periodDays: integer('period_days').notNull().default(30),
  trialEnabled: integer('trial_enabled', { mode: 'boolean' }).notNull().default(true),
  trialDays: integer('trial_days').notNull().default(1),
  paymentInstructions: text('payment_instructions').notNull().default(''),
  updatedBy: text('updated_by'),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const paymentMethods = sqliteTable(
  'payment_methods',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    currency: text('currency').notNull(),
    network: text('network').notNull(),
    walletAddress: text('wallet_address').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index('idx_payment_methods_sort').on(table.sortOrder)],
);

export const subscriptions = sqliteTable('subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  trialStartedAt: integer('trial_started_at', { mode: 'timestamp' }),
  trialExpiresAt: integer('trial_expires_at', { mode: 'timestamp' }),
  periodStart: integer('period_start', { mode: 'timestamp' }),
  periodEnd: integer('period_end', { mode: 'timestamp' }),
  exempt: integer('exempt', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const paymentRequests = sqliteTable(
  'payment_requests',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    methodId: integer('method_id').references(() => paymentMethods.id, { onDelete: 'set null' }),
    methodName: text('method_name').notNull().default(''),
    currency: text('currency').notNull(),
    network: text('network').notNull(),
    amount: text('amount').notNull(),
    txid: text('txid').notNull(),
    screenshotPath: text('screenshot_path'),
    screenshotName: text('screenshot_name'),
    screenshotMime: text('screenshot_mime'),
    periodDays: integer('period_days').notNull().default(30),
    status: text('status', { enum: ['pending', 'approved', 'rejected'] })
      .notNull()
      .default('pending'),
    adminNote: text('admin_note'),
    rejectReason: text('reject_reason'),
    reviewedBy: text('reviewed_by'),
    reviewedByName: text('reviewed_by_name'),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex('idx_payment_requests_txid').on(table.txid),
    index('idx_payment_requests_status').on(table.status),
    index('idx_payment_requests_user').on(table.userId),
    index('idx_payment_requests_created_at').on(table.createdAt),
  ],
);

export const userNotifications = sqliteTable(
  'user_notifications',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    read: integer('read', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index('idx_user_notifications_user').on(table.userId, table.read)],
);
