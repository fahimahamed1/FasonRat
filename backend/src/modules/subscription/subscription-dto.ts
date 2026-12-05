import { z } from 'zod';

const idParam = z.string().regex(/^\d+$/, 'Invalid id');

export const updateSubscriptionSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  monthlyPriceCents: z.number().int().min(50).max(1_000_000_000).optional(),
  periodDays: z.number().int().min(1).max(3650).optional(),
  trialEnabled: z.boolean().optional(),
  trialDays: z.number().int().min(0).max(90).optional(),
  paymentInstructions: z.string().max(5000).optional(),
});

export type UpdateSubscriptionSettingsBody = z.infer<typeof updateSubscriptionSettingsSchema>;

const paymentMethodBaseSchema = z.object({
  name: z.string().min(1).max(60),
  currency: z.string().min(2).max(20),
  network: z.string().min(1).max(30),
  walletAddress: z.string().min(10).max(256),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

export const createPaymentMethodSchema = paymentMethodBaseSchema;

export type CreatePaymentMethodBody = z.infer<typeof createPaymentMethodSchema>;

export const updatePaymentMethodSchema = paymentMethodBaseSchema.partial();

export type UpdatePaymentMethodBody = z.infer<typeof updatePaymentMethodSchema>;

export const paymentMethodIdSchema = z.object({
  id: idParam,
});

export type PaymentMethodIdParams = z.infer<typeof paymentMethodIdSchema>;

export const subscribeFormSchema = z.object({
  methodId: z.coerce.number().int().positive(),
  txid: z
    .string()
    .trim()
    .min(8)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/, 'Transaction ID can only contain letters, numbers, dashes and underscores'),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,9}(\.\d{1,8})?$/, 'Amount must be a positive number (e.g. 2 or 2.5)'),
});

export type SubscribeForm = z.infer<typeof subscribeFormSchema>;

export const listPaymentRequestsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  search: z.string().trim().max(128).optional(),
});

export type ListPaymentRequestsQuery = z.infer<typeof listPaymentRequestsQuerySchema>;

export const paymentRequestIdSchema = z.object({
  id: idParam,
});

export type PaymentRequestIdParams = z.infer<typeof paymentRequestIdSchema>;

export const approvePaymentSchema = z.object({
  adminNote: z.string().max(2000).optional(),
});

export type ApprovePaymentBody = z.infer<typeof approvePaymentSchema>;

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

export type RejectPaymentBody = z.infer<typeof rejectPaymentSchema>;

const userIdParam = z.string().regex(/^[0-9a-fA-F-]{10,64}$/, 'Invalid user id');

export const userSubscriptionParamsSchema = z.object({
  userId: userIdParam,
});

export type UserSubscriptionParams = z.infer<typeof userSubscriptionParamsSchema>;

export const grantSubscriptionSchema = z.object({
  days: z.number().int().min(1).max(3650),
});

export type GrantSubscriptionBody = z.infer<typeof grantSubscriptionSchema>;

export const setExemptionSchema = z.object({
  exempt: z.boolean(),
});

export type SetExemptionBody = z.infer<typeof setExemptionSchema>;
