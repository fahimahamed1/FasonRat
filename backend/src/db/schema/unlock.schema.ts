import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const unlockEvents = sqliteTable(
  'unlock_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    action: text('action').notNull().default(''),
    outcome: text('outcome').notNull().default(''),
    message: text('message').notNull().default(''),
    locked: integer('locked', { mode: 'boolean' }).notNull().default(false),
    timestamp: integer('timestamp', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('idx_unlock_recent').on(table.clientId, table.id)],
);
