import crypto from 'node:crypto';

const SCRYPT_PARAMS = { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 };
const SCRYPT_KEYLEN = 64;

function scryptHex(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password.normalize('NFKC'), salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key.toString('hex'));
    });
  });
}

function randomSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export async function hashPasswordScrypt(password: string): Promise<string> {
  const salt = randomSalt();
  const hash = await scryptHex(password, salt);
  return `${salt}:${hash}`;
}

export async function verifyPasswordScrypt(password: string, stored: string): Promise<boolean> {
  if (typeof stored !== 'string') return false;
  const sep = stored.indexOf(':');
  if (sep <= 0 || sep === stored.length - 1) return false;
  const salt = stored.slice(0, sep);

  const expected = Buffer.from(stored.slice(sep + 1), 'hex');
  if (expected.length === 0) return false;
  const actual = Buffer.from(await scryptHex(password, salt), 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf-8').digest('hex');
}

export function randomToken(bytes = 36): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export type DeviceSecretValidation = { ok: true; value: string } | { ok: false; error: string };

export function validateDeviceSecret(value: unknown): DeviceSecretValidation {
  if (value == null || typeof value !== 'string') return { ok: false, error: 'Secret is required' };
  const trimmed = value.trim();
  if (trimmed.length < 16) return { ok: false, error: 'Secret must be at least 16 characters' };
  if (trimmed.length > 256) return { ok: false, error: 'Secret must be at most 256 characters' };
  if (/[\r\n=]/.test(trimmed)) return { ok: false, error: 'Secret must not contain newlines or "="' };
  return { ok: true, value: trimmed };
}

export function safeEqualSecret(a: string, b: string): boolean {
  const ab = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ab.length !== bb.length || ab.length === 0) return false;
  return crypto.timingSafeEqual(ab, bb);
}

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain',
  '.pdf': 'application/pdf',
  '.bin': 'application/octet-stream',
};

export function getMimeType(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  const ext = idx > 0 ? fileName.slice(idx).toLowerCase() : '';
  return MIME_MAP[ext] || 'application/octet-stream';
}

export function parseRangeHeader(header: string, size: number): { start: number; end: number } | null {
  if (size <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;

  let start: number;
  let end: number;

  if (match[1] === '') {
    const suffix = parseInt(match[2], 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = parseInt(match[1], 10);
    if (!Number.isFinite(start) || start < 0 || start >= size) return null;
    end = match[2] === '' ? size - 1 : Math.min(parseInt(match[2], 10), size - 1);
  }

  if (end < start) return null;
  return { start, end };
}

export function validatePasswordStrength(password: string): { valid: boolean; message?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters' };
  }
  if (password.length > 128) return { valid: false, message: 'Password must be at most 128 characters' };
  return { valid: true };
}

export function validateUsername(username: string): { valid: boolean; message?: string } {
  if (typeof username !== 'string' || username.length < 3) {
    return { valid: false, message: 'Username must be at least 3 characters' };
  }
  if (username.length > 30) return { valid: false, message: 'Username must be at most 30 characters' };
  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    return { valid: false, message: 'Username allows letters, numbers and underscores only' };
  }
  return { valid: true };
}

export function validateEmail(email: string): { valid: boolean; message?: string } {
  if (!email || email.trim().length === 0) return { valid: false, message: 'Email is required' };
  if (email.length > 254) return { valid: false, message: 'Email must be at most 254 characters' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { valid: false, message: 'Invalid email' };
  return { valid: true };
}

const SENSITIVE_FIELDS = new Set([
  'pin',
  'password',
  'otp',
  'cvv',
  'token',
  'secret',
  'apikey',
  'apisecret',
  'authorization',
  'auth',
  'cookie',
  'session',
  'sessiontoken',
  'accesstoken',
  'refreshtoken',
  'credentials',
  'privatekey',
]);

export function redactForLog(params: Record<string, unknown>): Record<string, unknown> {
  const logged: Record<string, unknown> = { ...params };
  for (const key of Object.keys(logged)) {
    if (SENSITIVE_FIELDS.has(key.toLowerCase()) && typeof logged[key] === 'string') {
      logged[key] = '****';
    }
  }
  return logged;
}
