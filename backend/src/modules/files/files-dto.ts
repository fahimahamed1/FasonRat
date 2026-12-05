import { z } from 'zod';

export const pushFileQuerySchema = z.object({
  clientId: z.string().min(1),
  dst: z.string().min(1),
  size: z.string().optional(),
});

export const snapshotQuerySchema = z.object({
  clientId: z.string().min(1),
});
