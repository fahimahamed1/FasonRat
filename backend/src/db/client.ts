import { DatabaseSync } from 'node:sqlite';
import { drizzle, type NodeSQLiteDatabase } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { paths, ensureDataDir } from '../config/paths.js';

export type DB = NodeSQLiteDatabase;

let dbInstance: DB | null = null;
let sqliteDb: DatabaseSync | null = null;

export function getDb(): DB {
  if (!dbInstance) throw new Error('DB not ready');
  return dbInstance;
}

export function getSqliteDb(): DatabaseSync {
  if (!sqliteDb) throw new Error('DB not ready');
  return sqliteDb;
}

export function initDb(): DB {
  if (dbInstance && sqliteDb) return dbInstance;
  ensureDataDir();
  sqliteDb = new DatabaseSync(paths.dbPath);
  configure(sqliteDb);
  dbInstance = drizzle({ client: sqliteDb });
  migrate(dbInstance, { migrationsFolder: paths.migrationsDir });
  const checkpointTimer = setInterval(() => {
    try {
      walCheckpoint();
    } catch {}
  }, 300_000);
  checkpointTimer.unref();
  return dbInstance;
}

function configure(db: DatabaseSync): void {
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA cache_size = -64000');
  const row = db.prepare('PRAGMA auto_vacuum').get() as { auto_vacuum: number };
  if (row.auto_vacuum !== 2) {
    db.exec('PRAGMA auto_vacuum = INCREMENTAL');
    db.exec('VACUUM');
    db.exec('PRAGMA journal_mode = WAL');
  }
}

export function withTransaction<T>(fn: () => T): T {
  const db = getSqliteDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function walCheckpoint(): void {
  getSqliteDb().exec('PRAGMA wal_checkpoint(TRUNCATE)');
}

export function runDbMaintenance(): void {
  const db = getSqliteDb();
  db.exec('PRAGMA incremental_vacuum(256)');
  db.exec('PRAGMA optimize');
}

export function checkDbIntegrity(): boolean {
  const row = getSqliteDb().prepare('PRAGMA quick_check').get() as { quick_check: string } | undefined;
  return row?.quick_check === 'ok';
}

export function closeDb(): void {
  if (!sqliteDb) return;
  try {
    walCheckpoint();
  } catch {}
  sqliteDb.close();
  sqliteDb = null;
  dbInstance = null;
}
