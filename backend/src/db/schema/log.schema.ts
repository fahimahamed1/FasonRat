import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const logs = sqliteTable(
  'logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    type: text('type').notNull().default('INFO'),
    category: text('category').notNull().default('SYSTEM'),
    message: text('message').notNull(),
    details: text('details'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index('idx_logs_type').on(table.type),
    index('idx_logs_category').on(table.category),
    index('idx_logs_created_at').on(table.createdAt),
  ],
);

export const loginAttempts = sqliteTable(
  'login_attempts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ip: text('ip').notNull(),
    identifier: text('identifier').notNull().default(''),
    attemptedAt: integer('attempted_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index('idx_login_attempts_identifier').on(table.identifier, table.attemptedAt)],
);
