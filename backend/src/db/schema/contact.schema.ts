import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { clients } from './client.schema.js';

export const contacts = sqliteTable(
  'contacts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    contactId: integer('contact_id'),
    contactType: integer('contact_type'),
    name: text('name').notNull().default(''),
    number: text('number').notNull().default(''),
    email: text('email'),
    photoUri: text('photo_uri'),
    numbers: text('numbers').notNull().default('[]'),
    emails: text('emails').notNull().default('[]'),
  },
  (table) => [
    uniqueIndex('idx_contacts_dedup').on(table.clientId, table.contactId),
    index('idx_contacts_name').on(table.clientId, table.name),
  ],
);
