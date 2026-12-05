import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const messages = sqliteTable(
  'messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    address: text('address').notNull().default(''),
    body: text('body').notNull().default(''),
    type: integer('type').notNull().default(1),
    read: text('read').default('0'),
    seen: text('seen'),
    threadId: integer('thread_id'),
    person: text('person'),
    protocol: text('protocol'),
    deviceMessageId: integer('device_message_id'),
    date: integer('date', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('idx_messages_dedup').on(table.clientId, table.address, table.body, table.date),
    index('idx_messages_recent').on(table.clientId, table.date),
    index('idx_messages_thread').on(table.clientId, table.threadId),
  ],
);
