import crypto from 'node:crypto';
import { HttpError } from '../../shared/errors/index.js';
import { getDb } from '../../db/client.js';
import { settings } from '../../db/schema/index.js';
import { getConfig, updateConfig, parseConfigValue, defaultConfig } from '../../config/index.js';
import type { ServerConfig, SessionUser } from '../../shared/types/index.js';
import { validateDeviceSecret } from '../../shared/utils/index.js';
import { addLog } from '../../shared/audit/index.js';
import { getUserById, setUserDeviceSecret } from '../users/user-repository.js';
import { setBotToken, getMaskedToken } from '../telegram/bot-config.js';
import { ALLOWED_CONFIG_KEYS } from './settings-dto.js';

const ALLOWED_KEYS: readonly string[] = ALLOWED_CONFIG_KEYS;

function collectConfigKeys(obj: Record<string, unknown>, prefix?: string): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...collectConfigKeys(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

const KNOWN_CONFIG_KEYS = new Set<string>(
  collectConfigKeys(defaultConfig as unknown as Record<string, unknown>),
);

type PartialConfig = Pick<ServerConfig, 'port' | 'build' | 'logger'>;

export function getConfigForUser(user: SessionUser): ServerConfig | PartialConfig {
  const config = getConfig();
  if (user.role !== 'admin') {
    return {
      port: config.port,
      build: config.build,
      logger: config.logger,
    };
  }
  return { ...config, telegram: { ...config.telegram, botToken: getMaskedToken() } };
}

export async function updateConfigSetting(key: string, value: string): Promise<{ key: string; value: unknown }> {
  if (!key || value == null) {
    throw new HttpError(400, 'Key and value are required');
  }
  if (!KNOWN_CONFIG_KEYS.has(key)) {
    throw new HttpError(404, `Unknown configuration key: ${key}`);
  }
  if (!ALLOWED_KEYS.includes(key)) {
    throw new HttpError(403, 'This setting cannot be changed from the UI');
  }
  if (key === 'telegram.botToken') {
    return await setBotToken(value);
  }
  const parsedValue = parseConfigValue(value);
  updateConfig(key, parsedValue);
  const stringValue = String(value);
  getDb()
    .insert(settings)
    .values({ key, value: stringValue })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: stringValue, updatedAt: new Date() },
    })
    .run();
  return { key, value: parsedValue };
}

export function getDeviceSecret(userId: string): { deviceSecret: string | null } {
  const dbUser = getUserById(userId);
  return { deviceSecret: dbUser?.deviceSecret || null };
}

export function setDeviceSecret(userId: string, username: string, value: unknown): { deviceSecret: string } {
  const validation = validateDeviceSecret(value);
  if (!validation.ok) {
    throw new HttpError(400, validation.error);
  }
  const secret = validation.value;
  setUserDeviceSecret(userId, secret);
  addLog('AUTH', 'SECURITY', `User ${username} set their device secret manually`);
  return { deviceSecret: secret };
}

export function regenerateDeviceSecret(userId: string, username: string): { deviceSecret: string } {
  const newSecret = crypto.randomBytes(24).toString('base64url');
  setUserDeviceSecret(userId, newSecret);
  addLog('AUTH', 'SECURITY', `User ${username} regenerated their device secret`);
  return { deviceSecret: newSecret };
}

export { HttpError } from '../../shared/errors/index.js';
