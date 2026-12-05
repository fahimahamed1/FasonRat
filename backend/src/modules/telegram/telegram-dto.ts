import { z } from 'zod';

export const unlinkSchema = z.object({ id: z.string().min(1).max(64) });

export const pushToggleSchema = z.object({ enabled: z.boolean() });

export type UnlinkBody = z.infer<typeof unlinkSchema>;
export type PushToggleBody = z.infer<typeof pushToggleSchema>;
