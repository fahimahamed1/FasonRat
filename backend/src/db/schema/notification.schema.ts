import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const notifications = sqliteTable(
  'notifications',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    packageName: text('package_name').notNull().default(''),
    notifKey: text('notif_key').notNull().default(''),
    tag: text('tag').notNull().default(''),
    appName: text('app_name'),
    title: text('title'),
    content: text('content'),
    postTime: text('post_time'),
    ongoing: integer('ongoing', { mode: 'boolean' }),
    clearable: integer('clearable', { mode: 'boolean' }),
    category: text('category'),
    initial: integer('initial', { mode: 'boolean' }),
    actions: text('actions'),
    timestamp: integer('timestamp', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('idx_notifications_dedup').on(table.clientId, table.packageName, table.notifKey, table.tag),
    index('idx_notifications_recent').on(table.clientId, table.id),
  ],
);
