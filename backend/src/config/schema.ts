import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(32766),
  TRUSTED_ORIGINS: z.string().optional(),
  ADMIN_USERNAME: z.string().optional(),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),

  DEVICE_SECRET: z.string().min(16).max(256).optional(),
  MAX_TRANSFER_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(100 * 1024 * 1024 * 1024),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  TELEGRAM_API_BASE: z.string().url().default('https://api.telegram.org'),
});

export type EnvSchema = z.infer<typeof envSchema>;
