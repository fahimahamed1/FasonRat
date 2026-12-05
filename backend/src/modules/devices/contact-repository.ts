import { and, asc, eq, sql } from 'drizzle-orm';
import { getDb, withTransaction } from '../../db/client.js';
import { contacts } from '../../db/schema/index.js';

export interface ContactInput {
  contactId: number | null;
  contactType?: number | null;
  name: string;
  number: string;
  email?: string | null;
  photoUri?: string | null;
  numbers: unknown[];
  emails: string[];
}

function toRow(clientId: string, c: ContactInput) {
  return {
    clientId,
    ...(c.contactId != null ? { contactId: c.contactId } : {}),
    ...(c.contactType != null ? { contactType: c.contactType } : {}),
    name: c.name,
    number: c.number,
    ...(c.email != null ? { email: c.email } : {}),
    ...(c.photoUri != null ? { photoUri: c.photoUri } : {}),
    numbers: JSON.stringify(c.numbers ?? []),
    emails: JSON.stringify(c.emails ?? []),
  };
}

export function replaceContacts(clientId: string, inputs: ContactInput[]): void {
  const d = getDb();
  withTransaction(() => {
    d.delete(contacts).where(eq(contacts.clientId, clientId)).run();
    if (inputs.length > 0) {
      d.insert(contacts)
        .values(inputs.map((c) => toRow(clientId, c)))
        .onConflictDoNothing()
        .run();
    }
  });
}

export function insertContact(clientId: string, input: ContactInput): void {
  getDb().insert(contacts).values(toRow(clientId, input)).onConflictDoNothing().run();
}

export function updateContact(
  clientId: string,
  contactId: number,
  patch: { name?: string; number?: string; email?: string },
): boolean {
  const d = getDb();
  const row = d
    .select()
    .from(contacts)
    .where(and(eq(contacts.clientId, clientId), eq(contacts.contactId, contactId)))
    .get();
  if (!row) return false;
  const next: Partial<typeof contacts.$inferInsert> = {};
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.number !== undefined) {
    next.number = patch.number;
    const nums = parseJson<Record<string, unknown>[]>(row.numbers, []);
    if (patch.number === '') {
      next.number = '';
      next.numbers = JSON.stringify([]);
    } else if (nums.length > 0) {
      nums[0] = { ...nums[0], number: patch.number };
      next.numbers = JSON.stringify(nums);
    } else {
      next.numbers = JSON.stringify([{ number: patch.number, type: 2 }]);
    }
  }
  if (patch.email !== undefined) {
    const emails = parseJson<string[]>(row.emails, []);
    if (patch.email === '') {
      delete next.email;
      next.emails = JSON.stringify([]);
    } else {
      next.email = patch.email;
      if (emails.length > 0) {
        emails[0] = patch.email;
        next.emails = JSON.stringify(emails);
      } else {
        next.emails = JSON.stringify([patch.email]);
      }
    }
  }
  return (
    (d
      .update(contacts)
      .set(next)
      .where(and(eq(contacts.clientId, clientId), eq(contacts.contactId, contactId)))
      .run().changes as number) > 0
  );
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function listContacts(clientId: string): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d.select().from(contacts).where(eq(contacts.clientId, clientId)).orderBy(asc(contacts.name)).all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(contacts)
    .where(eq(contacts.clientId, clientId))
    .get();
  return { items: rows.map(formatContact), total: totalRow?.count ?? 0 };
}

function formatContact(row: typeof contacts.$inferSelect): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: row.name,
    number: row.number,
    numbers: parseJson<unknown[]>(row.numbers, []),
    emails: parseJson<string[]>(row.emails, []),
  };
  if (row.contactId != null) out.contactId = row.contactId;
  if (row.contactType != null) out.type = row.contactType;
  if (row.email != null) out.email = row.email;
  if (row.photoUri != null) out.photoUri = row.photoUri;
  return out;
}

export function deleteContactByDeviceId(clientId: string, contactId: number): number {
  return getDb()
    .delete(contacts)
    .where(and(eq(contacts.clientId, clientId), eq(contacts.contactId, contactId)))
    .run().changes as number;
}

export function clearContacts(clientId: string): number {
  return getDb().delete(contacts).where(eq(contacts.clientId, clientId)).run().changes as number;
}
