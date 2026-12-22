import { paginationQuerySchema } from '@multiwatch/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  getKickChannelBySlug,
  getKickChannelsBySlugs,
  getKickLiveStreamBySlug,
  getKickLiveStreams,
} from '../../services/kick/index.js';
import { AppError, sendSuccess } from '../../utils/http.js';

const slugParamsSchema = z.object({
  slug: z.string().min(1),
});

const refreshQuerySchema = z.object({
  refresh: z
    .enum(['true', 'false', '1', '0'])
    .transform((value) => value === 'true' || value === '1')
    .optional(),
});

const channelsQuerySchema = refreshQuerySchema.extend({
  slugs: z.string().optional(),
});

const liveQuerySchema = paginationQuerySchema.extend({
  slugs: z.string().optional(),
});

function parseSlugs(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function kickFollowingRoutes(app: FastifyInstance): Promise<void> {
  // Look up a single Kick channel profile by slug (for manual channel lookup/addition)
  app.get('/kick/channels/:slug', async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const { refresh } = refreshQuerySchema.parse(request.query);
    const channel = await getKickChannelBySlug(slug, { refresh });

    return sendSuccess(reply, channel);
  });

  // Batch look up Kick channel profiles by comma-separated slugs
  app.get('/kick/channels', async (request, reply) => {
    const query = channelsQuerySchema.parse(request.query);
    const slugs = parseSlugs(query.slugs);

    if (slugs.length === 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Query parameter "slugs" must contain at least one Kick channel slug.',
      );
    }

    const channels = await getKickChannelsBySlugs(slugs, { refresh: query.refresh });
    return sendSuccess(reply, { items: channels });
  });

  // Retrieve live stream info for a single Kick channel
  app.get('/kick/live/:slug', async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const { refresh } = refreshQuerySchema.parse(request.query);
    const stream = await getKickLiveStreamBySlug(slug, { refresh });

    return sendSuccess(reply, {
      isLive: stream !== null,
      stream,
    });
  });

  // Retrieve live Kick streams (paginated, optionally filtered by comma-separated slugs)
  app.get('/kick/live', async (request, reply) => {
    const query = liveQuerySchema.parse(request.query);
    const slugs = parseSlugs(query.slugs);

    const result = await getKickLiveStreams({
      slugs: slugs.length > 0 ? slugs : undefined,
      limit: query.limit,
      cursor: query.cursor,
      refresh: query.refresh,
    });

    return sendSuccess(reply, result);
  });
}
