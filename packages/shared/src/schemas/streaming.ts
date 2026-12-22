import { z } from 'zod';
import { platformSchema } from './platform.js';

export const streamerProfileSchema = z.object({
  platform: platformSchema,
  platformUserId: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().url().nullable(),
  channelUrl: z.string().url(),
});

export const followedChannelSchema = streamerProfileSchema.extend({
  followedAt: z.string().datetime(),
});

export const liveStreamSchema = z.object({
  id: z.string().min(1),
  platform: platformSchema,
  streamer: streamerProfileSchema,
  title: z.string(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  viewerCount: z.number().int().nonnegative(),
  startedAt: z.string().datetime(),
  language: z.string().nullable(),
  thumbnailUrl: z.string().url().nullable(),
  tags: z.array(z.string()),
  isMature: z.boolean(),
});

export const paginationInfoSchema = z.object({
  cursor: z.string().nullable(),
  hasMore: z.boolean(),
  total: z.number().int().nonnegative().optional(),
});

export function createPaginatedResultSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    pagination: paginationInfoSchema,
  });
}

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).optional(),
  refresh: z
    .enum(['true', 'false', '1', '0'])
    .transform((value) => value === 'true' || value === '1')
    .optional(),
});

export const addKickChannelSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, 'Kick channel username is required.')
    .max(64, 'Kick channel username is too long.'),
  notes: z.string().trim().max(200).optional(),
});

export const savedKickChannelSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  streamerId: z.string().uuid().nullable(),
  kickUsername: z.string().min(1),
  notes: z.string().nullable(),
  profile: streamerProfileSchema.nullable(),
  isLive: z.boolean(),
  liveStream: liveStreamSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
