import type {
  ApiErrorCode,
  ApiErrorDetail,
  ApiResponse,
  ConnectedAccountSummary,
  HealthData,
  OAuthStartResponse,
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

export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? extensionEnv.apiUrl).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 10_000;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...init.headers,
        },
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
  };
}

export const apiClient = createApiClient();
