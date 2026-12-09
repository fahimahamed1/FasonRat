import { sqliteTable, text, integer, index, primaryKey } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema.js';

export const clients = sqliteTable(
  'clients',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').references(() => user.id, { onDelete: 'set null' }),
    ip: text('ip').default(''),
    country: text('country'),
    city: text('city'),
    timezone: text('timezone'),
    firstSeen: integer('first_seen', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    lastSeen: integer('last_seen', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    online: integer('online', { mode: 'boolean' }).default(false),
    reconnectCount: integer('reconnect_count').default(0),
    deviceModel: text('device_model'),
    deviceBrand: text('device_brand'),
    deviceVersion: text('device_version'),
    visibilityHidden: integer('visibility_hidden', { mode: 'boolean' }).default(false),
    cameraPermission: integer('camera_permission', { mode: 'boolean' }).default(false),
    currentPath: text('current_path').default(''),
    gpsInterval: integer('gps_interval').default(0),
  },
  (table) => [
    index('idx_clients_owner').on(table.ownerId),
    index('idx_clients_presence').on(table.online, table.lastSeen),
  ],
);

export const deviceState = sqliteTable(
  'device_state',
  {
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    stateKey: text('state_key').notNull(),
    value: text('value').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.clientId, table.stateKey] })],
);
