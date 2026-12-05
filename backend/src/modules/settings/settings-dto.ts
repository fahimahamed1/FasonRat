import { z } from 'zod';

export const setConfigSchema = z.object({
  key: z.string().min(1).max(100),
  value: z.string().max(10000),
});

export type SetConfigBody = z.infer<typeof setConfigSchema>;

export const setDeviceSecretSchema = z.object({
  value: z
    .string()
    .min(16)
    .max(256)
    .refine((v) => !/[\r\n=]/.test(v), 'Secret must not contain newlines or "=" characters'),
});

export type SetDeviceSecretBody = z.infer<typeof setDeviceSecretSchema>;

export const ALLOWED_CONFIG_KEYS = [
  'logger.console.enabled',
  'build.showServerUrl',
  'security.allowRegistration',
  'telegram.enabled',
  'telegram.botToken',
] as const;

export type AllowedConfigKey = (typeof ALLOWED_CONFIG_KEYS)[number];
