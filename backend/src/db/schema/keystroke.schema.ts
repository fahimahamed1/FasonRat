import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const keystrokes = sqliteTable(
  'keystrokes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    packageName: text('package_name').notNull().default(''),
    keyText: text('key_text').notNull().default(''),
    isPassword: integer('is_password', { mode: 'boolean' }).notNull().default(false),
    eventType: text('event_type').notNull().default(''),
    ts: integer('ts').notNull(),
    inputType: integer('input_type'),
    viewId: text('view_id'),
  },
  (table) => [
    uniqueIndex('idx_keystrokes_dedup').on(table.clientId, table.ts, table.packageName, table.eventType, table.keyText),
    index('idx_keystrokes_recent').on(table.clientId, table.ts),
  ],
);
