import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const commands = sqliteTable(
  'commands',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    action: text('action'),
    params: text('params').default('{}'),
    envelope: text('envelope'),
    status: text('status', { enum: ['queued', 'sent', 'delivered', 'responded', 'failed'] })
      .notNull()
      .default('queued'),
    sentAt: integer('sent_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    deliveredAt: integer('delivered_at', { mode: 'timestamp_ms' }),
    respondedAt: integer('responded_at', { mode: 'timestamp_ms' }),
    responseSummary: text('response_summary'),
  },
  (table) => [
    index('idx_commands_queue').on(table.clientId, table.status, table.sentAt),
    index('idx_commands_sent_at').on(table.sentAt),
  ],
);
