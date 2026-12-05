import { z } from 'zod';
import { ALL_PERMISSIONS } from '../../shared/types/index.js';

const permissionEnum = z.enum(ALL_PERMISSIONS as [string, ...string[]]);

export const createUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'user']).optional().default('user'),
  permissions: z.array(permissionEnum).optional(),
  validityDays: z.number().int().min(1).max(3650).optional(),
});

export type CreateUserBody = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  email: z.string().email().max(254).optional(),
  role: z.enum(['admin', 'user']).optional(),
  permissions: z.array(permissionEnum).optional(),
  validityDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export type UpdateUserBody = z.infer<typeof updateUserSchema>;

export const updatePermissionsSchema = z.object({
  permissions: z.array(permissionEnum),
});

export type UpdatePermissionsBody = z.infer<typeof updatePermissionsSchema>;

export const defaultPermissionsSchema = z.object({
  permissions: z.array(permissionEnum),
});

export type DefaultPermissionsBody = z.infer<typeof defaultPermissionsSchema>;

export const resetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

export type ResetPasswordBody = z.infer<typeof resetPasswordSchema>;

export const setDeviceSecretSchema = z.object({
  value: z
    .string()
    .min(16)
    .max(256)
    .refine((v) => !/[\r\n=]/.test(v), 'Secret must not contain newlines or "=" characters'),
});

export type SetDeviceSecretBody = z.infer<typeof setDeviceSecretSchema>;
