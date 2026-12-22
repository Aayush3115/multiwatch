import type {
  FollowedChannel,
  LiveStream,
  PaginatedResult,
  PaginationQuery,
  TwitchUserProfile,
} from '@multiwatch/shared';
import { eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { connectedAccounts } from '../../db/schema/index.js';
import { TtlCache } from '../../utils/cache.js';
import { decryptToken, encryptToken } from '../../utils/crypto.js';
import { AppError } from '../../utils/http.js';

const TWITCH_AUTH_BASE = 'https://id.twitch.tv/oauth2';
const TWITCH_HELIX_BASE = 'https://api.twitch.tv/helix';
const TOKEN_REFRESH_BUFFER_MS = 60 * 1000;
const TWITCH_PROFILE_CACHE_TTL_MS = 15 * 60 * 1000;
const TWITCH_THUMBNAIL_WIDTH = 440;
const TWITCH_THUMBNAIL_HEIGHT = 248;
const DEFAULT_PAGE_LIMIT = 20;
const MAX_HELIX_BATCH_SIZE = 100;

const twitchUserProfileCache = new TtlCache(2000);

export interface TwitchTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string[];
  token_type: string;
}

interface TwitchHelixUsersResponse {
  data: Array<{
    id: string;
    login: string;
    display_name: string;
    email?: string;
    profile_image_url: string;
  }>;
}

interface TwitchHelixFollowedChannelsResponse {
  total: number;
  data: Array<{
    broadcaster_id: string;
    broadcaster_login: string;
    broadcaster_name: string;
    followed_at: string;
  }>;
  pagination?: {
    cursor?: string;
  };
}

interface TwitchHelixLiveStreamsResponse {
  data: Array<{
    id: string;
    user_id: string;
    user_login: string;
    user_name: string;
    game_id: string;
    game_name: string;
    type: string;
    title: string;
    viewer_count: number;
    started_at: string;
    language: string;
    thumbnail_url: string;
    tag_ids?: string[];
    tags?: string[];
    is_mature: boolean;
  }>;
  pagination?: {
    cursor?: string;
  };
}

function getTwitchCredentials(): { clientId: string; clientSecret: string; redirectUri: string } {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET must be configured in the server environment.',
    );
  }

  return {
    clientId: env.TWITCH_CLIENT_ID,
    clientSecret: env.TWITCH_CLIENT_SECRET,
    redirectUri: env.TWITCH_REDIRECT_URI,
  };
}

export function getTwitchAuthorizationUrl(state: string): string {
  const { clientId, redirectUri } = getTwitchCredentials();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: env.TWITCH_SCOPES.join(' '),
    state,
  });

  return `${TWITCH_AUTH_BASE}/authorize?${params.toString()}`;
}

export async function exchangeTwitchCode(code: string): Promise<TwitchTokenResponse> {
  const { clientId, clientSecret, redirectUri } = getTwitchCredentials();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });

  const response = await fetch(`${TWITCH_AUTH_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new AppError(502, 'INTERNAL_ERROR', `Twitch token exchange failed: ${text}`);
  }

  return (await response.json()) as TwitchTokenResponse;
}

export async function refreshTwitchToken(refreshToken: string): Promise<TwitchTokenResponse> {
  const { clientId, clientSecret } = getTwitchCredentials();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const response = await fetch(`${TWITCH_AUTH_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new AppError(401, 'UNAUTHORIZED', `Twitch token refresh failed: ${text}`);
  }

  return (await response.json()) as TwitchTokenResponse;
}

export async function revokeTwitchToken(accessToken: string): Promise<void> {
  const { clientId } = getTwitchCredentials();
  const body = new URLSearchParams({
    client_id: clientId,
    token: accessToken,
  });

  await fetch(`${TWITCH_AUTH_BASE}/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
}

async function twitchHelixFetch<T>(
  path: string,
  accessToken: string,
  params?: URLSearchParams,
): Promise<T> {
  const { clientId } = getTwitchCredentials();
  const query = params && params.size > 0 ? `?${params.toString()}` : '';
  const response = await fetch(`${TWITCH_HELIX_BASE}${path}${query}`, {
    headers: {
      'Client-Id': clientId,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    if (response.status === 401) {
      throw new AppError(401, 'UNAUTHORIZED', `Twitch API unauthorized: ${text}`);
    }
    if (response.status === 403) {
      throw new AppError(403, 'FORBIDDEN', `Twitch API forbidden: ${text}`);
    }
    throw new AppError(502, 'INTERNAL_ERROR', `Twitch API request to ${path} failed: ${text}`);
  }

  return (await response.json()) as T;
}

function buildTwitchChannelUrl(username: string): string {
  return `https://www.twitch.tv/${encodeURIComponent(username)}`;
}

function normalizeTwitchThumbnailUrl(templateUrl: string): string | null {
  if (!templateUrl) {
    return null;
  }

  return templateUrl
    .replace('{width}', String(TWITCH_THUMBNAIL_WIDTH))
    .replace('{height}', String(TWITCH_THUMBNAIL_HEIGHT));
}

export async function getTwitchUserProfile(accessToken: string): Promise<TwitchUserProfile> {
  const payload = await twitchHelixFetch<TwitchHelixUsersResponse>('/users', accessToken);
  const user = payload.data[0];

  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'Twitch returned no user profile for this token.');
  }

  const profile: TwitchUserProfile = {
    id: user.id,
    login: user.login,
    displayName: user.display_name,
    email: user.email,
    profileImageUrl: user.profile_image_url,
  };

  twitchUserProfileCache.set(profile.id, profile, TWITCH_PROFILE_CACHE_TTL_MS);

  return profile;
}

export async function getTwitchUsersByIds(
  accessToken: string,
  userIds: string[],
): Promise<Map<string, TwitchUserProfile>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const result = new Map<string, TwitchUserProfile>();
  const missingIds: string[] = [];

  for (const id of uniqueIds) {
    const cached = twitchUserProfileCache.get<TwitchUserProfile>(id);
    if (cached) {
      result.set(id, cached);
    } else {
      missingIds.push(id);
    }
  }

  for (let i = 0; i < missingIds.length; i += MAX_HELIX_BATCH_SIZE) {
    const batch = missingIds.slice(i, i + MAX_HELIX_BATCH_SIZE);
    const params = new URLSearchParams();
    for (const id of batch) {
      params.append('id', id);
    }

    const payload = await twitchHelixFetch<TwitchHelixUsersResponse>('/users', accessToken, params);
    for (const user of payload.data) {
      const profile: TwitchUserProfile = {
        id: user.id,
        login: user.login,
        displayName: user.display_name,
        email: user.email,
        profileImageUrl: user.profile_image_url,
      };
      twitchUserProfileCache.set(profile.id, profile, TWITCH_PROFILE_CACHE_TTL_MS);
      result.set(profile.id, profile);
    }
  }

  return result;
}

export async function getTwitchFollowedChannels(
  accessToken: string,
  twitchUserId: string,
  options: PaginationQuery = {},
): Promise<PaginatedResult<FollowedChannel>> {
  const limit = options.limit ?? DEFAULT_PAGE_LIMIT;
  const params = new URLSearchParams({
    user_id: twitchUserId,
    first: String(limit),
  });

  if (options.cursor) {
    params.set('after', options.cursor);
  }

  const payload = await twitchHelixFetch<TwitchHelixFollowedChannelsResponse>(
    '/channels/followed',
    accessToken,
    params,
  );

  let profiles = new Map<string, TwitchUserProfile>();
  if (payload.data.length > 0) {
    try {
      profiles = await getTwitchUsersByIds(
        accessToken,
        payload.data.map((entry) => entry.broadcaster_id),
      );
    } catch {
      // Best-effort avatar enrichment; return channels with null avatars if /users fails.
    }
  }

  const items: FollowedChannel[] = payload.data.map((entry) => {
    const profile = profiles.get(entry.broadcaster_id);
    return {
      platform: 'twitch',
      platformUserId: entry.broadcaster_id,
      username: entry.broadcaster_login,
      displayName: entry.broadcaster_name,
      avatarUrl: profile?.profileImageUrl ?? null,
      channelUrl: buildTwitchChannelUrl(entry.broadcaster_login),
      followedAt: entry.followed_at,
    };
  });

  const cursor = payload.pagination?.cursor ?? null;

  return {
    items,
    pagination: {
      cursor,
      hasMore: Boolean(cursor),
      total: payload.total,
    },
  };
}

export async function getTwitchLiveFollowedStreams(
  accessToken: string,
  twitchUserId: string,
  options: PaginationQuery = {},
): Promise<PaginatedResult<LiveStream>> {
  const limit = options.limit ?? DEFAULT_PAGE_LIMIT;
  const params = new URLSearchParams({
    user_id: twitchUserId,
    first: String(limit),
  });

  if (options.cursor) {
    params.set('after', options.cursor);
  }

  const payload = await twitchHelixFetch<TwitchHelixLiveStreamsResponse>(
    '/streams/followed',
    accessToken,
    params,
  );

  let profiles = new Map<string, TwitchUserProfile>();
  if (payload.data.length > 0) {
    try {
      profiles = await getTwitchUsersByIds(
        accessToken,
        payload.data.map((entry) => entry.user_id),
      );
    } catch {
      // Best-effort avatar enrichment; return streams with null avatars if /users fails.
    }
  }

  const items: LiveStream[] = payload.data.map((entry) => {
    const profile = profiles.get(entry.user_id);
    return {
      id: entry.id,
      platform: 'twitch',
      streamer: {
        platform: 'twitch',
        platformUserId: entry.user_id,
        username: entry.user_login,
        displayName: entry.user_name,
        avatarUrl: profile?.profileImageUrl ?? null,
        channelUrl: buildTwitchChannelUrl(entry.user_login),
      },
      title: entry.title,
      categoryId: entry.game_id || null,
      categoryName: entry.game_name || null,
      viewerCount: entry.viewer_count,
      startedAt: entry.started_at,
      language: entry.language || null,
      thumbnailUrl: normalizeTwitchThumbnailUrl(entry.thumbnail_url),
      tags: entry.tags ?? [],
      isMature: entry.is_mature,
    };
  });

  const cursor = payload.pagination?.cursor ?? null;

  return {
    items,
    pagination: {
      cursor,
      hasMore: Boolean(cursor),
    },
  };
}

export async function ensureValidTwitchAccessToken(connectedAccountId: string): Promise<string> {
  const [account] = await db
    .select()
    .from(connectedAccounts)
    .where(eq(connectedAccounts.id, connectedAccountId))
    .limit(1);

  if (!account) {
    throw new AppError(404, 'NOT_FOUND', 'Connected Twitch account not found.');
  }

  const expiresAtMs = account.tokenExpiresAt ? account.tokenExpiresAt.getTime() : 0;
  const needsRefresh =
    !account.tokenExpiresAt || expiresAtMs - Date.now() <= TOKEN_REFRESH_BUFFER_MS;

  if (!needsRefresh) {
    return decryptToken(account.accessToken);
  }

  if (!account.refreshToken) {
    throw new AppError(401, 'UNAUTHORIZED', 'No Twitch refresh token available. Please reconnect.');
  }

  const refreshed = await refreshTwitchToken(decryptToken(account.refreshToken));
  const nextExpiresAt = new Date(Date.now() + refreshed.expires_in * 1000);

  await db
    .update(connectedAccounts)
    .set({
      accessToken: encryptToken(refreshed.access_token),
      refreshToken: refreshed.refresh_token
        ? encryptToken(refreshed.refresh_token)
        : account.refreshToken,
      tokenExpiresAt: nextExpiresAt,
      scopes: refreshed.scope ?? account.scopes,
      updatedAt: new Date(),
    })
    .where(eq(connectedAccounts.id, account.id));

  return refreshed.access_token;
}
