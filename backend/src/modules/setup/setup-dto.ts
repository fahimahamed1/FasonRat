import { z } from 'zod';

export const completeSetupSchema = z
  .object({
    admin: z.object({
      username: z
        .string()
        .min(3)
        .max(30)
        .regex(/^[a-zA-Z0-9_]+$/),
      email: z.string().email().max(254),
      password: z.string().min(8).max(128),
    }),
    deviceSecret: z
      .string()
      .min(8)
      .max(256)
      .refine((v) => !/[\r\n=]/.test(v), 'Secret must not contain newlines or "=" characters')
      .optional(),
    generateDeviceSecret: z.boolean().optional(),
  })
  .refine(
    (data) => data.generateDeviceSecret || (data.deviceSecret && data.deviceSecret.length > 0),
    'Device secret is required - choose auto-generate or enter one manually',
  );

export type CompleteSetupBody = z.infer<typeof completeSetupSchema>;
