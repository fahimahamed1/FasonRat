import { envSchema, type EnvSchema } from './schema.js';

export type { EnvSchema };

let validated: EnvSchema | null = null;

export function parseEnv(): EnvSchema {
  if (validated) return validated;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  validated = result.data;
  return validated;
}

function envValue(name: string): string | undefined {
  const fromValidated = validated?.[name as keyof EnvSchema];
  return typeof fromValidated === 'string' ? fromValidated : process.env[name];
}

export const env = {
  get nodeEnv(): string {
    return envValue('NODE_ENV') ?? 'development';
  },
  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  },
  get isDev(): boolean {
    return this.nodeEnv !== 'production';
  },
  get port(): number {
    const raw = envValue('PORT');
    const n = parseInt(raw ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 32766;
  },
  get maxTransferBytes(): number {
    const raw = envValue('MAX_TRANSFER_BYTES');
    const n = parseInt(raw ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 100 * 1024 * 1024 * 1024;
  },
  get logLevel(): string {
    return envValue('LOG_LEVEL') ?? 'info';
  },
  get telegramApiBase(): string {
    const raw = envValue('TELEGRAM_API_BASE');
    if (!raw) return 'https://api.telegram.org';
    try {
      return new URL(raw).origin;
    } catch {
      return 'https://api.telegram.org';
    }
  },
  get trustedOrigins(): string[] | null {
    const raw = envValue('TRUSTED_ORIGINS');
    return raw
      ? raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : null;
  },
  get corsAllowedOrigins(): string[] {
    const out = new Set<string>();
    const add = (raw?: string | null): void => {
      if (!raw) return;
      try {
        out.add(new URL(raw).origin);
      } catch {}
    };

    add(`http://localhost:${this.port}`);
    for (const origin of this.trustedOrigins ?? []) add(origin);
    if (this.isDev) {
      out.add('http://localhost:5173');
      out.add('http://127.0.0.1:5173');
    }
    return [...out];
  },
  get adminPassword(): string | undefined {
    return envValue('ADMIN_PASSWORD');
  },
  get adminUsername(): string | undefined {
    return envValue('ADMIN_USERNAME');
  },
  get adminEmail(): string | undefined {
    return envValue('ADMIN_EMAIL');
  },
  get deviceSecret(): string | undefined {
    return envValue('DEVICE_SECRET');
  },
  get metricsToken(): string | undefined {
    return envValue('METRICS_TOKEN');
  },
} as const;
