import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const clientFiles = sqliteTable(
  'client_files',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    fileType: text('file_type').notNull(),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type'),
    storagePath: text('storage_path').notNull(),
    fileSize: integer('file_size').default(0),
    sha256: text('sha256'),
    durationMs: integer('duration_ms'),
    width: integer('width'),
    height: integer('height'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index('idx_client_files_client').on(table.clientId, table.fileType),
    uniqueIndex('idx_client_files_sha').on(table.clientId, table.sha256),
  ],
);
