import type { Platform } from './platform.js';

export interface OAuthStartResponse {
  provider: Platform;
  authorizeUrl: string;
  state: string;
}

export interface ConnectedAccountSummary {
  id: string;
  userId: string;
  platform: Platform;
  platformUserId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  scopes: string[];
  tokenExpiresAt: string | null;
}

export interface TwitchUserProfile {
  id: string;
  login: string;
  displayName: string;
  email?: string;
  profileImageUrl: string;
}
