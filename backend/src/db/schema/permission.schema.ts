import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const permissionEvents = sqliteTable(
  'permission_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    summary: text('summary').notNull().default(''),
    changes: text('changes').notNull().default('[]'),
    timestamp: integer('timestamp', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('idx_permission_events_recent').on(table.clientId, table.id)],
);
