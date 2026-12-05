import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema.js';

export const buildRecords = sqliteTable(
  'build_records',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    serverUrl: text('server_url').notNull(),
    homePageUrl: text('home_page_url').notNull(),
    appName: text('app_name').notNull().default('Fason'),
    status: text('status', { enum: ['started', 'completed', 'failed', 'interrupted'] }).default('started'),
    storagePath: text('storage_path'),
    fileSize: integer('file_size').default(0),
    sha256: text('sha256'),
    error: text('error'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
  },
  (table) => [index('idx_build_records_user').on(table.userId, table.status)],
);
