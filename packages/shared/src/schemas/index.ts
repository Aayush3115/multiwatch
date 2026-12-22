import { z } from 'zod';

export const platformSchema = z.enum(['twitch', 'kick']);

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  timestamp: z.string(),
});
