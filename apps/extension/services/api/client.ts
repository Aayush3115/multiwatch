import type {
  AddKickChannelRequest,
  ApiErrorCode,
  ApiErrorDetail,
  ApiResponse,
  ConnectedAccountSummary,
  FollowedChannel,
  HealthData,
  LiveStream,
  OAuthStartResponse,
  PaginatedResult,
  PaginationQuery,
  SavedKickChannel,
  StreamerProfile,
  TwitchUserProfile,
} from '@multiwatch/shared';
import { extensionEnv } from '../../config/env.js';

export interface TwitchAuthAccountPayload {
  account: ConnectedAccountSummary;
  profile: TwitchUserProfile;
}

export type TwitchSessionStatusResponse =
  | { status: 'pending' }
  | {
      status: 'completed';
      account: ConnectedAccountSummary;
      profile: TwitchUserProfile;
    };

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details?: ApiErrorDetail[];

  constructor(status: number, code: ApiErrorCode, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

function buildPaginationQueryString(options: PaginationQuery = {}): string {
  const params = new URLSearchParams();
  if (options.limit !== undefined) {
    params.set('limit', String(options.limit));
  }
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  if (options.refresh) {
    params.set('refresh', 'true');
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? extensionEnv.apiUrl).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 10_000;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = new Headers(init.headers);
      if (init.body !== undefined && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? controller.signal,
      });

      const payload = (await response.json()) as ApiResponse<T>;

      if (!payload.success) {
        throw new ApiClientError(
          response.status,
          payload.error.code,
          payload.error.message,
          payload.error.details,
        );
      }

      return payload.data;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getHealth: () => request<HealthData>('/health'),

    startTwitchAuth: (userId?: string) => {
      const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
      return request<OAuthStartResponse>(`/api/auth/twitch/start${query}`);
    },

    pollTwitchSession: (state: string) =>
      request<TwitchSessionStatusResponse>(`/api/auth/twitch/session/${encodeURIComponent(state)}`),

    getTwitchProfile: (userId: string) =>
      request<TwitchAuthAccountPayload>('/api/auth/twitch/me', {
        headers: { 'x-user-id': userId },
      }),

    refreshTwitchToken: (userId: string) =>
      request<{ account: ConnectedAccountSummary }>('/api/auth/twitch/refresh', {
        method: 'POST',
        headers: { 'x-user-id': userId },
      }),

    disconnectTwitch: (userId: string) =>
      request<{ disconnected: true; platform: 'twitch' }>('/api/auth/twitch/disconnect', {
        method: 'DELETE',
        headers: { 'x-user-id': userId },
      }),

    getFollowedTwitchChannels: (userId: string, options?: PaginationQuery) =>
      request<PaginatedResult<FollowedChannel>>(
        `/api/following/twitch/channels${buildPaginationQueryString(options)}`,
        {
          headers: { 'x-user-id': userId },
        },
      ),

    getLiveFollowedTwitchStreams: (userId: string, options?: PaginationQuery) =>
      request<PaginatedResult<LiveStream>>(
        `/api/following/twitch/live${buildPaginationQueryString(options)}`,
        {
          headers: { 'x-user-id': userId },
        },
      ),

    getKickChannel: (slug: string, options?: { refresh?: boolean }) => {
      const query = options?.refresh ? '?refresh=true' : '';
      return request<StreamerProfile>(
        `/api/following/kick/channels/${encodeURIComponent(slug)}${query}`,
      );
    },

    getKickChannels: (slugs: string[], options?: { refresh?: boolean }) => {
      const params = new URLSearchParams({ slugs: slugs.join(',') });
      if (options?.refresh) {
        params.set('refresh', 'true');
      }
      return request<{ items: StreamerProfile[] }>(
        `/api/following/kick/channels?${params.toString()}`,
      );
    },

    getKickLiveStream: (slug: string, options?: { refresh?: boolean }) => {
      const query = options?.refresh ? '?refresh=true' : '';
      return request<{ isLive: boolean; stream: LiveStream | null }>(
        `/api/following/kick/live/${encodeURIComponent(slug)}${query}`,
      );
    },

    getKickLiveStreams: (options?: PaginationQuery & { slugs?: string[] }) => {
      const params = new URLSearchParams();
      if (options?.slugs && options.slugs.length > 0) {
        params.set('slugs', options.slugs.join(','));
      }
      if (options?.limit !== undefined) {
        params.set('limit', String(options.limit));
      }
      if (options?.cursor) {
        params.set('cursor', options.cursor);
      }
      if (options?.refresh) {
        params.set('refresh', 'true');
      }
      const query = params.toString();
      return request<PaginatedResult<LiveStream>>(
        `/api/following/kick/live${query ? `?${query}` : ''}`,
      );
    },

    getSavedKickChannels: (userId: string, options?: { refresh?: boolean }) => {
      const query = options?.refresh ? '?refresh=true' : '';
      return request<{ items: SavedKickChannel[] }>(`/api/following/kick/saved${query}`, {
        headers: { 'x-user-id': userId },
      });
    },

    addSavedKickChannel: (userId: string, payload: AddKickChannelRequest) =>
      request<SavedKickChannel>('/api/following/kick/saved', {
        method: 'POST',
        headers: { 'x-user-id': userId },
        body: JSON.stringify(payload),
      }),

    removeSavedKickChannel: (userId: string, id: string) =>
      request<{ removed: true; id: string }>(
        `/api/following/kick/saved/${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { 'x-user-id': userId },
        },
      ),
  };
}

export const apiClient = createApiClient();
