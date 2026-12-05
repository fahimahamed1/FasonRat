import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema.js';

export const telegramLinks = sqliteTable(
  'telegram_links',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    chatId: text('chat_id').notNull(),
    telegramUsername: text('telegram_username'),
    pushEnabled: integer('push_enabled', { mode: 'boolean' }).default(false),
    linkedAt: integer('linked_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    lastActiveAt: integer('last_active_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    sessionExpiresAt: integer('session_expires_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('idx_telegram_links_user').on(table.userId),
    uniqueIndex('telegram_links_chat_id_unique').on(table.chatId),
  ],
);
