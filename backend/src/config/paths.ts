import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

export const paths = {
  rootDir: ROOT_DIR,
  dataDir: DATA_DIR,
  dbPath: path.join(DATA_DIR, 'fasonrat.db'),
  migrationsDir: path.join(ROOT_DIR, 'drizzle'),
  factoryDir: path.join(ROOT_DIR, 'app', 'factory'),
  baseApkPath: path.join(ROOT_DIR, 'app', 'factory', 'baseApp', 'Fason.apk'),
  keystoreDir: path.join(ROOT_DIR, 'src', 'modules', 'builder', 'apk-signer', 'keystore'),
  workDir: path.join(DATA_DIR, 'build', 'work'),
  builderDir: path.join(DATA_DIR, 'builder'),
  uploadsDir: path.join(DATA_DIR, 'uploads'),
  filesDir: path.join(DATA_DIR, 'files'),
} as const;

export function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function createBuildDir(): string {
  fs.mkdirSync(paths.workDir, { recursive: true });
  return fs.mkdtempSync(path.join(paths.workDir, 'build-'));
}
