import { z } from 'zod';

export const platformSchema = z.enum(['twitch', 'kick']);

export const externalAccountRefSchema = z.object({
  platform: platformSchema,
  platformUserId: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().min(1),
});
