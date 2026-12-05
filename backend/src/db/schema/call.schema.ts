import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const callLog = sqliteTable(
  'call_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    callId: integer('call_id'),
    number: text('number').notNull().default(''),
    name: text('name').notNull().default(''),
    duration: text('duration').notNull().default('0'),
    type: integer('type').notNull().default(-1),
    countryIso: text('country_iso'),
    phoneAccountId: text('phone_account_id'),
    date: integer('date', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('idx_call_log_dedup').on(table.clientId, table.callId),
    index('idx_call_log_recent').on(table.clientId, table.date),
  ],
);
