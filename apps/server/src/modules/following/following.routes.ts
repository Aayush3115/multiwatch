import {
  paginationQuerySchema,
  type FollowedChannel,
  type LiveStream,
  type PaginatedResult,
} from '@multiwatch/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../../db/index.js';
import { connectedAccounts, type ConnectedAccount } from '../../db/schema/index.js';
import {
  ensureValidTwitchAccessToken,
  getTwitchFollowedChannels,
  getTwitchLiveFollowedStreams,
} from '../../services/twitch/index.js';
import { TtlCache } from '../../utils/cache.js';
import { AppError, sendSuccess } from '../../utils/http.js';
import { getRequestUserId } from '../../utils/request.js';

const FOLLOWED_CHANNELS_CACHE_TTL_MS = 5 * 60 * 1000;
const LIVE_STREAMS_CACHE_TTL_MS = 30 * 1000;
const DEFAULT_PAGE_LIMIT = 20;

const followingCache = new TtlCache(1000);

function buildCacheKey(
  kind: 'channels' | 'live',
  userId: string,
  limit: number,
  cursor?: string,
): string {
  return `twitch:${kind}:${userId}:${limit}:${cursor ?? ''}`;
}

export function invalidateUserFollowingCache(userId: string): void {
  followingCache.deleteByPrefix(`twitch:channels:${userId}:`);
  followingCache.deleteByPrefix(`twitch:live:${userId}:`);
}

async function getConnectedTwitchAccount(userId: string): Promise<ConnectedAccount> {
  const [account] = await db
    .select()
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.platform, 'twitch')))
    .limit(1);

  if (!account) {
    throw new AppError(404, 'NOT_FOUND', 'No Twitch account connected for this user.');
  }

  return account;
}

export async function followingRoutes(app: FastifyInstance): Promise<void> {
  // Retrieve authenticated user's followed Twitch channels (paginated + cached)
  app.get('/twitch/channels', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);
    const query = paginationQuerySchema.parse(request.query);
    const limit = query.limit ?? DEFAULT_PAGE_LIMIT;
    const cacheKey = buildCacheKey('channels', userId, limit, query.cursor);

    if (!query.refresh) {
      const cached = followingCache.get<PaginatedResult<FollowedChannel>>(cacheKey);
      if (cached) {
        reply.header('X-Cache', 'HIT');
        return sendSuccess(reply, cached);
      }
    }

    const account = await getConnectedTwitchAccount(userId);
    const accessToken = await ensureValidTwitchAccessToken(account.id);
    const result = await getTwitchFollowedChannels(accessToken, account.platformUserId, {
      limit,
      cursor: query.cursor,
    });

    followingCache.set(cacheKey, result, FOLLOWED_CHANNELS_CACHE_TTL_MS);
    reply.header('X-Cache', 'MISS');

    return sendSuccess(reply, result);
  });

  // Retrieve currently live followed Twitch streams (paginated + cached)
  app.get('/twitch/live', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);
    const query = paginationQuerySchema.parse(request.query);
    const limit = query.limit ?? DEFAULT_PAGE_LIMIT;
    const cacheKey = buildCacheKey('live', userId, limit, query.cursor);

    if (!query.refresh) {
      const cached = followingCache.get<PaginatedResult<LiveStream>>(cacheKey);
      if (cached) {
        reply.header('X-Cache', 'HIT');
        return sendSuccess(reply, cached);
      }
    }

    const account = await getConnectedTwitchAccount(userId);
    const accessToken = await ensureValidTwitchAccessToken(account.id);
    const result = await getTwitchLiveFollowedStreams(accessToken, account.platformUserId, {
      limit,
      cursor: query.cursor,
    });

    followingCache.set(cacheKey, result, LIVE_STREAMS_CACHE_TTL_MS);
    reply.header('X-Cache', 'MISS');

    return sendSuccess(reply, result);
  });
}
