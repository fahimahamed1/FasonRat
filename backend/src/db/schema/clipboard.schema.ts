import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const clipboardEvents = sqliteTable(
  'clipboard_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    length: integer('length').notNull().default(0),
    label: text('label'),
    mimeType: text('mime_type'),
    timestamp: integer('timestamp', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('idx_clipboard_recent').on(table.clientId, table.id)],
);
