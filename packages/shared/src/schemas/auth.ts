import { z } from 'zod';
import { platformSchema } from './platform.js';

export const oauthStartResponseSchema = z.object({
  provider: platformSchema,
  authorizeUrl: z.string().url(),
  state: z.string().min(1),
});

export const connectedAccountSummarySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  platform: platformSchema,
  platformUserId: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().url().nullable(),
  scopes: z.array(z.string()),
  tokenExpiresAt: z.string().nullable(),
});
