import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().min(1).max(254),
  password: z.string().min(1).max(128),
});

export type LoginBody = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
});

export type RegisterBody = z.infer<typeof registerSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  email: z.string().email().max(254).optional(),
});

export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;

export const revokeSessionSchema = z.object({
  id: z.string().min(1),
});

export type RevokeSessionBody = z.infer<typeof revokeSessionSchema>;
