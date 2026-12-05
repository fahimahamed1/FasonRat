import { and, eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { clients, deviceState } from '../../db/schema/index.js';

export function getDeviceOwnerId(clientId: string): string | null {
  const row = getDb().select({ ownerId: clients.ownerId }).from(clients).where(eq(clients.id, clientId)).get();
  return row?.ownerId ?? null;
}

export function assignDevice(clientId: string, ownerId: string): boolean {
  return (getDb().update(clients).set({ ownerId }).where(eq(clients.id, clientId)).run().changes as number) > 0;
}

export function unassignDevice(clientId: string): boolean {
  return (getDb().update(clients).set({ ownerId: null }).where(eq(clients.id, clientId)).run().changes as number) > 0;
}

export function getState<T = unknown>(clientId: string, stateKey: string): T | null {
  const row = getDb()
    .select({ value: deviceState.value })
    .from(deviceState)
    .where(and(eq(deviceState.clientId, clientId), eq(deviceState.stateKey, stateKey)))
    .get();
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export function setState(clientId: string, stateKey: string, value: unknown): void {
  getDb()
    .insert(deviceState)
    .values({ clientId, stateKey, value: JSON.stringify(value ?? null), updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [deviceState.clientId, deviceState.stateKey],
      set: { value: JSON.stringify(value ?? null), updatedAt: new Date() },
    })
    .run();
}

export function deleteStates(clientId: string, stateKeys: string[]): void {
  if (stateKeys.length === 0) return;
  const d = getDb();
  for (const key of stateKeys) {
    d.delete(deviceState)
      .where(and(eq(deviceState.clientId, clientId), eq(deviceState.stateKey, key)))
      .run();
  }
}
