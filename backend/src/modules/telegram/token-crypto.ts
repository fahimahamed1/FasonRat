import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../../config/paths.js';
import { log, errMsg } from '../../shared/logger/index.js';

const KEY_FILE = path.join(paths.dataDir, 'telegram.key');
const PREFIX = 'v1.';

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  fs.mkdirSync(paths.dataDir, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    const raw = fs.readFileSync(KEY_FILE);
    if (raw.length === 32) {
      cachedKey = raw;
      return cachedKey;
    }
    log.warn('telegram.key has invalid size, regenerating');
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key, { mode: 0o600 });
  cachedKey = key;
  return cachedKey;
}

export function encryptToken(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}.${tag.toString('base64')}.${data.toString('base64')}`;
}

export function decryptToken(stored: string): string | null {
  try {
    if (!stored.startsWith(PREFIX)) return null;
    const parts = stored.slice(PREFIX.length).split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const data = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
    return data.toString('utf8');
  } catch (err) {
    log.warn(`Token decryption failed: ${errMsg(err)}`);
    return null;
  }
}

export function isEncryptedToken(value: string): boolean {
  return value.startsWith(PREFIX);
}
