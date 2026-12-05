import type { ServerConfig } from '../shared/types/index.js';
import { getDb } from '../db/client.js';
import { settings } from '../db/schema/index.js';
import { log, errMsg } from '../shared/logger/index.js';
import { env } from './env.js';

export const defaultConfig: ServerConfig = {
  port: env.port,
  debug: false,
  socket: {
    pingInterval: 25000,
    pingTimeout: 60000,
    maxHttpBufferSize: 50_000_000,
    transports: ['polling', 'websocket'],
    cors: {
      origin: true,
      methods: ['GET', 'POST', 'DELETE', 'PUT', 'PATCH', 'OPTIONS'],
    },
  },
  rateLimit: {
    windowMs: 60_000,
    maxRequests: 10_000,
  },
  build: {
    timeout: 600_000,
    showServerUrl: true,
  },
  security: {
    sessionTimeout: 86_400_000,
    loginAttempts: 5,
    loginLockout: 900_000,
    allowRegistration: false,
  },
  logger: {
    maxDbLogs: 10_000,
    files: {
      maxSize: '20m',
      errorRetention: '30d',
    },
    console: {
      enabled: true,
    },
  },
  telegram: {
    enabled: false,
    botToken: '',
  },
};

const runtimeConfig: ServerConfig = structuredClone(defaultConfig);

export function getConfig(): Readonly<ServerConfig> {
  return deepFreeze(structuredClone(runtimeConfig));
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) deepFreeze(value);
  }
  return obj;
}

export function parseConfigValue(value: unknown): unknown {
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  const str = String(value);
  if (str === 'true') return true;
  if (str === 'false') return false;
  const num = Number(str);
  if (!isNaN(num) && str.trim() !== '') return num;
  return str;
}

export function updateConfig(key: string, value: unknown): void {
  const keys = key.split('.');
  for (const k of keys) {
    if (k === '__proto__' || k === 'prototype' || k === 'constructor') {
      throw new Error(`Forbidden key: "${k}"`);
    }
  }

  let obj = runtimeConfig as unknown as Record<string, unknown>;
  for (let i = 0; i < keys.length - 1; i++) {
    if (obj[keys[i]] === undefined || obj[keys[i]] === null) {
      throw new Error(`Unknown key: "${key}"`);
    }
    obj = obj[keys[i]] as Record<string, unknown>;
  }

  const leaf = keys[keys.length - 1];
  if (!(leaf in obj)) throw new Error(`Unknown key: "${key}"`);

  const existing = obj[leaf];
  if (typeof existing === 'boolean' && typeof value !== 'boolean') {
    throw new Error(`Key "${key}" expects boolean, got ${typeof value}`);
  }
  if (typeof existing === 'number' && typeof value !== 'number') {
    throw new Error(`Key "${key}" expects number, got ${typeof value}`);
  }

  obj[leaf] = value;
}

export function loadPersistedSettings(): void {
  try {
    const all = getDb().select().from(settings).all();
    const rootKeys = new Set(Object.keys(runtimeConfig));
    for (const setting of all) {
      if (!rootKeys.has(setting.key.split('.')[0])) continue;
      try {
        updateConfig(setting.key, parseConfigValue(setting.value));
      } catch (err) {
        log.warn(`Skipped setting "${setting.key}": ${errMsg(err)}`);
      }
    }
  } catch (err) {
    log.warn(`Settings load failed: ${errMsg(err)}`);
  }
}
