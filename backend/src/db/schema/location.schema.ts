import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const locations = sqliteTable(
  'locations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    latitude: real('latitude').notNull(),
    longitude: real('longitude').notNull(),
    accuracy: real('accuracy'),
    speed: real('speed'),
    provider: text('provider'),
    altitude: real('altitude'),
    bearing: real('bearing'),
    isMock: integer('is_mock', { mode: 'boolean' }),
    fixTime: integer('fix_time', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('idx_locations_recent').on(table.clientId, table.id)],
);
