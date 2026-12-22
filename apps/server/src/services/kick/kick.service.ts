import type { LiveStream, PaginatedResult, StreamerProfile } from '@multiwatch/shared';
import { env } from '../../config/env.js';
import { TtlCache } from '../../utils/cache.js';
import { AppError } from '../../utils/http.js';

const TOKEN_REFRESH_BUFFER_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const CHANNEL_CACHE_TTL_MS = 10 * 60 * 1000;
const USER_CACHE_TTL_MS = 15 * 60 * 1000;
const LIVE_STREAM_CACHE_TTL_MS = 30 * 1000;
const MAX_SLUG_BATCH_SIZE = 50;
const DEFAULT_PAGE_LIMIT = 20;

const kickChannelCache = new TtlCache(2000);
const kickUserAvatarCache = new TtlCache(2000);
const kickLiveCache = new TtlCache(1000);

interface KickTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

interface KickUserRecord {
  user_id: number;
  name: string;
  profile_picture?: string | null;
}

interface KickCategoryRecord {
  id: number;
  name: string;
  thumbnail?: string | null;
}

interface KickChannelStreamRecord {
  is_live: boolean;
  is_mature?: boolean;
  key?: string | null;
  language?: string | null;
  start_time?: string | null;
  thumbnail?: string | null;
  url?: string | null;
  viewer_count?: number;
}

interface KickChannelRecord {
  broadcaster_user_id: number;
  slug: string;
  channel_description?: string | null;
  banner_picture?: string | null;
  stream_title?: string | null;
  category?: KickCategoryRecord | null;
  stream?: KickChannelStreamRecord | null;
}

interface KickLivestreamRecord {
  broadcaster_user_id: number;
  channel_id?: number;
  slug: string;
  stream_title?: string | null;
  language?: string | null;
  has_mature_content?: boolean;
  viewer_count?: number;
  thumbnail?: string | null;
  started_at?: string | null;
  category?: KickCategoryRecord | null;
  profile_picture?: string | null;
}

interface KickApiEnvelope<T> {
  data: T;
  message?: string;
}

let cachedAppToken: { token: string; expiresAt: number } | null = null;

function getKickCredentials(): {
  clientId: string;
  clientSecret: string;
  apiBaseUrl: string;
  authUrl: string;
} {
  if (!env.KICK_CLIENT_ID || !env.KICK_CLIENT_SECRET) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'KICK_CLIENT_ID and KICK_CLIENT_SECRET must be configured in the server environment.',
    );
  }

  return {
    clientId: env.KICK_CLIENT_ID,
    clientSecret: env.KICK_CLIENT_SECRET,
    apiBaseUrl: env.KICK_API_BASE_URL.replace(/\/+$/, ''),
    authUrl: env.KICK_AUTH_URL,
  };
}

export function normalizeKickSlug(input: string): string {
  return input
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

function buildKickChannelUrl(slug: string): string {
  return `https://kick.com/${encodeURIComponent(slug)}`;
}

async function getKickAppAccessToken(forceRefresh = false): Promise<string> {
  if (
    !forceRefresh &&
    cachedAppToken &&
    cachedAppToken.expiresAt - Date.now() > TOKEN_REFRESH_BUFFER_MS
  ) {
    return cachedAppToken.token;
  }

  const { clientId, clientSecret, authUrl } = getKickCredentials();
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  let response: Response;
  try {
    response = await fetch(authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new AppError(
      502,
      'INTERNAL_ERROR',
      `Failed to reach Kick OAuth server: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }

  if (!response.ok) {
    const text = await response.text();
    if (response.status === 429) {
      throw new AppError(429, 'INTERNAL_ERROR', 'Kick OAuth rate limit exceeded. Try again shortly.');
    }
    throw new AppError(502, 'INTERNAL_ERROR', `Kick app token request failed: ${text}`);
  }

  const payload = (await response.json()) as KickTokenResponse;
  cachedAppToken = {
    token: payload.access_token,
    expiresAt: Date.now() + payload.expires_in * 1000,
  };

  return payload.access_token;
}

async function kickApiFetch<T>(
  path: string,
  params?: URLSearchParams,
  retried = false,
): Promise<T> {
  const { apiBaseUrl } = getKickCredentials();
  const accessToken = await getKickAppAccessToken(retried);
  const query = params && params.size > 0 ? `?${params.toString()}` : '';

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}${query}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new AppError(
      502,
      'INTERNAL_ERROR',
      `Failed to reach Kick API (${path}): ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }

  if (response.status === 401 && !retried) {
    cachedAppToken = null;
    return kickApiFetch<T>(path, params, true);
  }

  if (!response.ok) {
    const text = await response.text();
    if (response.status === 401) {
      throw new AppError(401, 'UNAUTHORIZED', `Kick API unauthorized: ${text}`);
    }
    if (response.status === 403) {
      throw new AppError(403, 'FORBIDDEN', `Kick API forbidden: ${text}`);
    }
    if (response.status === 404) {
      throw new AppError(404, 'NOT_FOUND', `Kick resource not found: ${path}`);
    }
    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      const hint = retryAfter ? ` Retry after ${retryAfter}s.` : '';
      throw new AppError(429, 'INTERNAL_ERROR', `Kick API rate limit exceeded.${hint}`);
    }
    throw new AppError(502, 'INTERNAL_ERROR', `Kick API request to ${path} failed: ${text}`);
  }

  return (await response.json()) as T;
}

async function getKickUsersByIds(userIds: number[]): Promise<Map<number, KickUserRecord>> {
  const uniqueIds = Array.from(new Set(userIds.filter((id) => Number.isFinite(id))));
  const result = new Map<number, KickUserRecord>();
  const missingIds: number[] = [];

  for (const id of uniqueIds) {
    const cached = kickUserAvatarCache.get<KickUserRecord>(String(id));
    if (cached) {
      result.set(id, cached);
    } else {
      missingIds.push(id);
    }
  }

  for (let i = 0; i < missingIds.length; i += MAX_SLUG_BATCH_SIZE) {
    const batch = missingIds.slice(i, i + MAX_SLUG_BATCH_SIZE);
    const params = new URLSearchParams();
    for (const id of batch) {
      params.append('id', String(id));
    }

    const payload = await kickApiFetch<KickApiEnvelope<KickUserRecord[]>>('/users', params);
    for (const user of payload.data ?? []) {
      kickUserAvatarCache.set(String(user.user_id), user, USER_CACHE_TTL_MS);
      result.set(user.user_id, user);
    }
  }

  return result;
}

function normalizeChannelToStreamer(
  channel: KickChannelRecord,
  user?: KickUserRecord,
): StreamerProfile {
  return {
    platform: 'kick',
    platformUserId: String(channel.broadcaster_user_id),
    username: channel.slug,
    displayName: user?.name ?? channel.slug,
    avatarUrl: user?.profile_picture ?? null,
    channelUrl: buildKickChannelUrl(channel.slug),
  };
}

function normalizeChannelToLiveStream(
  channel: KickChannelRecord,
  user?: KickUserRecord,
): LiveStream | null {
  if (!channel.stream?.is_live) {
    return null;
  }

  return {
    id: `${channel.broadcaster_user_id}:${channel.stream.start_time ?? 'live'}`,
    platform: 'kick',
    streamer: normalizeChannelToStreamer(channel, user),
    title: channel.stream_title ?? '',
    categoryId: channel.category ? String(channel.category.id) : null,
    categoryName: channel.category?.name ?? null,
    viewerCount: channel.stream.viewer_count ?? 0,
    startedAt: channel.stream.start_time ?? new Date().toISOString(),
    language: channel.stream.language ?? null,
    thumbnailUrl: channel.stream.thumbnail ?? null,
    tags: [],
    isMature: Boolean(channel.stream.is_mature),
  };
}

function normalizeLivestreamRecord(
  record: KickLivestreamRecord,
  user?: KickUserRecord,
): LiveStream {
  const streamer: StreamerProfile = {
    platform: 'kick',
    platformUserId: String(record.broadcaster_user_id),
    username: record.slug,
    displayName: user?.name ?? record.slug,
    avatarUrl: record.profile_picture ?? user?.profile_picture ?? null,
    channelUrl: buildKickChannelUrl(record.slug),
  };

  return {
    id: String(record.channel_id ?? record.broadcaster_user_id),
    platform: 'kick',
    streamer,
    title: record.stream_title ?? '',
    categoryId: record.category ? String(record.category.id) : null,
    categoryName: record.category?.name ?? null,
    viewerCount: record.viewer_count ?? 0,
    startedAt: record.started_at ?? new Date().toISOString(),
    language: record.language ?? null,
    thumbnailUrl: record.thumbnail ?? null,
    tags: [],
    isMature: Boolean(record.has_mature_content),
  };
}

async function fetchKickChannelRecords(slugs: string[]): Promise<KickChannelRecord[]> {
  const normalizedSlugs = Array.from(new Set(slugs.map(normalizeKickSlug).filter(Boolean)));
  const records: KickChannelRecord[] = [];

  for (let i = 0; i < normalizedSlugs.length; i += MAX_SLUG_BATCH_SIZE) {
    const batch = normalizedSlugs.slice(i, i + MAX_SLUG_BATCH_SIZE);
    const params = new URLSearchParams();
    for (const slug of batch) {
      params.append('slug', slug);
    }

    const payload = await kickApiFetch<KickApiEnvelope<KickChannelRecord[]>>('/channels', params);
    if (Array.isArray(payload.data)) {
      records.push(...payload.data);
    }
  }

  return records;
}

export async function getKickChannelsBySlugs(
  slugs: string[],
  options: { refresh?: boolean } = {},
): Promise<StreamerProfile[]> {
  const normalizedSlugs = Array.from(new Set(slugs.map(normalizeKickSlug).filter(Boolean)));
  if (normalizedSlugs.length === 0) {
    return [];
  }

  const cachedProfiles = new Map<string, StreamerProfile>();
  const missingSlugs: string[] = [];

  for (const slug of normalizedSlugs) {
    if (!options.refresh) {
      const cached = kickChannelCache.get<StreamerProfile>(`profile:${slug}`);
      if (cached) {
        cachedProfiles.set(slug, cached);
        continue;
      }
    }
    missingSlugs.push(slug);
  }

  if (missingSlugs.length > 0) {
    const records = await fetchKickChannelRecords(missingSlugs);
    let users = new Map<number, KickUserRecord>();

    if (records.length > 0) {
      try {
        users = await getKickUsersByIds(records.map((r) => r.broadcaster_user_id));
      } catch {
        // Best-effort avatar/display name enrichment.
      }
    }

    for (const record of records) {
      const profile = normalizeChannelToStreamer(record, users.get(record.broadcaster_user_id));
      const keySlug = normalizeKickSlug(record.slug);
      kickChannelCache.set(`profile:${keySlug}`, profile, CHANNEL_CACHE_TTL_MS);
      cachedProfiles.set(keySlug, profile);
    }
  }

  return normalizedSlugs
    .map((slug) => cachedProfiles.get(slug))
    .filter((profile): profile is StreamerProfile => Boolean(profile));
}

export async function getKickChannelBySlug(
  slug: string,
  options: { refresh?: boolean } = {},
): Promise<StreamerProfile> {
  const normalized = normalizeKickSlug(slug);
  if (!normalized) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid Kick channel slug is required.');
  }

  const profiles = await getKickChannelsBySlugs([normalized], options);
  const profile = profiles[0];

  if (!profile) {
    throw new AppError(404, 'NOT_FOUND', `Kick channel "${normalized}" was not found.`);
  }

  return profile;
}

export async function getKickLiveStreamBySlug(
  slug: string,
  options: { refresh?: boolean } = {},
): Promise<LiveStream | null> {
  const normalized = normalizeKickSlug(slug);
  if (!normalized) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid Kick channel slug is required.');
  }

  const cacheKey = `live:slug:${normalized}`;
  if (!options.refresh) {
    const cached = kickLiveCache.get<{ stream: LiveStream | null }>(cacheKey);
    if (cached) {
      return cached.stream;
    }
  }

  const records = await fetchKickChannelRecords([normalized]);
  const channel = records[0];

  if (!channel) {
    throw new AppError(404, 'NOT_FOUND', `Kick channel "${normalized}" was not found.`);
  }

  let user: KickUserRecord | undefined;
  if (channel.stream?.is_live) {
    try {
      const users = await getKickUsersByIds([channel.broadcaster_user_id]);
      user = users.get(channel.broadcaster_user_id);
    } catch {
      // Best-effort avatar/display name enrichment.
    }
  }

  const stream = normalizeChannelToLiveStream(channel, user);
  kickLiveCache.set(cacheKey, { stream }, LIVE_STREAM_CACHE_TTL_MS);

  return stream;
}

export interface KickLiveStreamsQuery {
  slugs?: string[];
  limit?: number;
  cursor?: string;
  refresh?: boolean;
}

export async function getKickLiveStreams(
  options: KickLiveStreamsQuery = {},
): Promise<PaginatedResult<LiveStream>> {
  const limit = options.limit ?? DEFAULT_PAGE_LIMIT;
  const normalizedSlugs = options.slugs
    ? Array.from(new Set(options.slugs.map(normalizeKickSlug).filter(Boolean)))
    : [];

  const cacheKey = `live:list:${normalizedSlugs.join(',')}:${limit}:${options.cursor ?? ''}`;
  if (!options.refresh) {
    const cached = kickLiveCache.get<PaginatedResult<LiveStream>>(cacheKey);
    if (cached) {
      return cached;
    }
  }

  // If specific slugs are requested (e.g. manual Kick channels), resolve via /channels.
  if (normalizedSlugs.length > 0) {
    const records = await fetchKickChannelRecords(normalizedSlugs);
    const liveRecords = records.filter((r) => r.stream?.is_live);

    let users = new Map<number, KickUserRecord>();
    if (liveRecords.length > 0) {
      try {
        users = await getKickUsersByIds(liveRecords.map((r) => r.broadcaster_user_id));
      } catch {
        // Best-effort avatar/display name enrichment.
      }
    }

    const allStreams = liveRecords
      .map((record) => normalizeChannelToLiveStream(record, users.get(record.broadcaster_user_id)))
      .filter((s): s is LiveStream => Boolean(s))
      .sort((a, b) => b.viewerCount - a.viewerCount);

    const offset = options.cursor ? Math.max(0, Number.parseInt(options.cursor, 10) || 0) : 0;
    const pageItems = allStreams.slice(offset, offset + limit);
    const nextOffset = offset + limit;
    const hasMore = nextOffset < allStreams.length;

    const result: PaginatedResult<LiveStream> = {
      items: pageItems,
      pagination: {
        cursor: hasMore ? String(nextOffset) : null,
        hasMore,
        total: allStreams.length,
      },
    };

    kickLiveCache.set(cacheKey, result, LIVE_STREAM_CACHE_TTL_MS);
    return result;
  }

  // General live stream discovery via GET /livestreams
  const params = new URLSearchParams({
    limit: String(limit),
    sort: 'viewer_count',
  });

  if (options.cursor) {
    params.set('cursor', options.cursor);
  }

  const payload = await kickApiFetch<
    KickApiEnvelope<KickLivestreamRecord[]> & { pagination?: { cursor?: string } }
  >('/livestreams', params);

  const records = Array.isArray(payload.data) ? payload.data : [];
  let users = new Map<number, KickUserRecord>();
  if (records.length > 0) {
    try {
      users = await getKickUsersByIds(records.map((r) => r.broadcaster_user_id));
    } catch {
      // Best-effort avatar/display name enrichment.
    }
  }

  const items = records.map((record) =>
    normalizeLivestreamRecord(record, users.get(record.broadcaster_user_id)),
  );
  const nextCursor = payload.pagination?.cursor ?? null;

  const result: PaginatedResult<LiveStream> = {
    items,
    pagination: {
      cursor: nextCursor,
      hasMore: Boolean(nextCursor),
    },
  };

  kickLiveCache.set(cacheKey, result, LIVE_STREAM_CACHE_TTL_MS);
  return result;
}

export function invalidateKickCache(): void {
  kickChannelCache.clear();
  kickLiveCache.clear();
}
