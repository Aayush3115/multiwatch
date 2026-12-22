import type { TwitchUserProfile } from '@multiwatch/shared';
import { eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { connectedAccounts } from '../../db/schema/index.js';
import { decryptToken, encryptToken } from '../../utils/crypto.js';
import { AppError } from '../../utils/http.js';

const TWITCH_AUTH_BASE = 'https://id.twitch.tv/oauth2';
const TWITCH_HELIX_BASE = 'https://api.twitch.tv/helix';
const TOKEN_REFRESH_BUFFER_MS = 60 * 1000;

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

export async function getTwitchUserProfile(accessToken: string): Promise<TwitchUserProfile> {
  const { clientId } = getTwitchCredentials();

  const response = await fetch(`${TWITCH_HELIX_BASE}/users`, {
    headers: {
      'Client-Id': clientId,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new AppError(
      response.status === 401 ? 401 : 502,
      response.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR',
      `Failed to fetch Twitch user profile: ${text}`,
    );
  }

  const payload = (await response.json()) as TwitchHelixUsersResponse;
  const user = payload.data[0];

  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'Twitch returned no user profile for this token.');
  }

  return {
    id: user.id,
    login: user.login,
    displayName: user.display_name,
    email: user.email,
    profileImageUrl: user.profile_image_url,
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
