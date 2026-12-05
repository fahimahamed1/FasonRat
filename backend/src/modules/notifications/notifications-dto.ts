import { z } from 'zod';

export const notificationIdSchema = z.object({
  id: z.string().regex(/^\d+$/, 'Invalid id'),
});

export type NotificationIdParams = z.infer<typeof notificationIdSchema>;
