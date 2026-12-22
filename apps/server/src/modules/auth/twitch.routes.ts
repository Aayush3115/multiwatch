import type {
  ConnectedAccountSummary,
  OAuthStartResponse,
  TwitchUserProfile,
} from '@multiwatch/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { connectedAccounts, users, type ConnectedAccount } from '../../db/schema/index.js';
import {
  ensureValidTwitchAccessToken,
  exchangeTwitchCode,
  getTwitchAuthorizationUrl,
  getTwitchUserProfile,
  refreshTwitchToken,
  revokeTwitchToken,
} from '../../services/twitch/index.js';
import { decryptToken, encryptToken } from '../../utils/crypto.js';
import { AppError, sendSuccess } from '../../utils/http.js';
import {
  consumeCompletedOAuthSession,
  consumeOAuthState,
  createOAuthState,
  hasPendingOAuthState,
  recordCompletedOAuthSession,
} from '../../utils/oauth-state.js';

const startQuerySchema = z.object({
  userId: z.string().uuid().optional(),
});

const callbackQuerySchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

const userIdSchema = z.string().uuid();

function toAccountSummary(account: ConnectedAccount): ConnectedAccountSummary {
  return {
    id: account.id,
    userId: account.userId,
    platform: account.platform,
    platformUserId: account.platformUserId,
    username: account.username,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl,
    scopes: account.scopes ?? [],
    tokenExpiresAt: account.tokenExpiresAt ? account.tokenExpiresAt.toISOString() : null,
  };
}

function getRequestUserId(headers: Record<string, unknown>, query: unknown): string {
  const headerValue = headers['x-user-id'];
  const queryUserId =
    query && typeof query === 'object' && 'userId' in query
      ? (query as { userId?: unknown }).userId
      : undefined;

  const raw = typeof headerValue === 'string' ? headerValue : queryUserId;
  const parsed = userIdSchema.safeParse(raw);

  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid userId (UUID) is required.');
  }

  return parsed.data;
}

export async function twitchAuthRoutes(app: FastifyInstance): Promise<void> {
  // Start Twitch OAuth flow (returns authorizeUrl + CSRF state)
  app.get('/twitch/start', async (request, reply) => {
    const query = startQuerySchema.parse(request.query);
    const state = createOAuthState('twitch', query.userId);
    const authorizeUrl = getTwitchAuthorizationUrl(state);

    const data: OAuthStartResponse = {
      provider: 'twitch',
      authorizeUrl,
      state,
    };

    return sendSuccess(reply, data);
  });

  // Handle Twitch OAuth callback, fetch profile, and store encrypted tokens
  app.get('/twitch/callback', async (request, reply) => {
    const { code, state } = callbackQuerySchema.parse(request.query);
    const storedState = consumeOAuthState(state, 'twitch');

    if (!storedState) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid or expired OAuth state.');
    }

    const tokens = await exchangeTwitchCode(code);
    const profile = await getTwitchUserProfile(tokens.access_token);
    const tokenExpiresAt = new Date(Date.now() + tokens.expires_in * 1000);
    const encryptedAccess = encryptToken(tokens.access_token);
    const encryptedRefresh = tokens.refresh_token ? encryptToken(tokens.refresh_token) : null;

    // Look up existing connected Twitch account
    const [existingAccount] = await db
      .select()
      .from(connectedAccounts)
      .where(
        and(
          eq(connectedAccounts.platform, 'twitch'),
          eq(connectedAccounts.platformUserId, profile.id),
        ),
      )
      .limit(1);

    let targetUserId = storedState.userId ?? existingAccount?.userId;

    if (!targetUserId) {
      const [newUser] = await db
        .insert(users)
        .values({
          email: profile.email ?? null,
          displayName: profile.displayName,
          avatarUrl: profile.profileImageUrl,
        })
        .returning({ id: users.id });

      if (!newUser) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Failed to create user account.');
      }

      targetUserId = newUser.id;
    }

    let savedAccount: ConnectedAccount | undefined;

    if (existingAccount) {
      [savedAccount] = await db
        .update(connectedAccounts)
        .set({
          username: profile.login,
          displayName: profile.displayName,
          avatarUrl: profile.profileImageUrl,
          accessToken: encryptedAccess,
          refreshToken: encryptedRefresh ?? existingAccount.refreshToken,
          tokenExpiresAt,
          scopes: tokens.scope ?? existingAccount.scopes,
          updatedAt: new Date(),
        })
        .where(eq(connectedAccounts.id, existingAccount.id))
        .returning();
    } else {
      [savedAccount] = await db
        .insert(connectedAccounts)
        .values({
          userId: targetUserId,
          platform: 'twitch',
          platformUserId: profile.id,
          username: profile.login,
          displayName: profile.displayName,
          avatarUrl: profile.profileImageUrl,
          accessToken: encryptedAccess,
          refreshToken: encryptedRefresh,
          tokenExpiresAt,
          scopes: tokens.scope ?? [],
        })
        .returning();
    }

    if (!savedAccount) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Failed to persist connected Twitch account.');
    }

    const accountSummary = toAccountSummary(savedAccount);
    recordCompletedOAuthSession(state, 'twitch', accountSummary, profile);

    const accept = request.headers.accept ?? '';
    if (accept.includes('application/json') && !accept.includes('text/html')) {
      return sendSuccess(reply, {
        account: accountSummary,
        profile,
      });
    }

    const safeName = profile.displayName.replace(/[&<>"']/g, (ch) => {
      const map: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return map[ch] ?? ch;
    });

    return reply.type('text/html; charset=utf-8').send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>CrossLive — Twitch Connected</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
      .card { background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 28px 32px; max-width: 380px; text-align: center; }
      .badge { display: inline-block; background: rgba(168,85,247,0.15); color: #d8b4fe; border: 1px solid rgba(168,85,247,0.3); border-radius: 999px; padding: 4px 12px; font-size: 12px; font-weight: 600; margin-bottom: 12px; }
      h1 { font-size: 18px; margin: 0 0 8px; }
      p { font-size: 13px; color: #a1a1aa; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">Twitch Connected</div>
      <h1>Welcome, ${safeName}</h1>
      <p>Your Twitch account is now linked to CrossLive. You can close this tab and return to the extension.</p>
    </div>
  </body>
</html>`);
  });

  // Poll completion status for an in-progress Twitch OAuth state (used by extension popup)
  app.get('/twitch/session/:state', async (request, reply) => {
    const params = z.object({ state: z.string().min(1) }).parse(request.params);
    const completed = consumeCompletedOAuthSession(params.state, 'twitch');

    if (completed) {
      return sendSuccess(reply, {
        status: 'completed' as const,
        account: completed.account,
        profile: completed.profile,
      });
    }

    if (hasPendingOAuthState(params.state, 'twitch')) {
      return sendSuccess(reply, {
        status: 'pending' as const,
      });
    }

    throw new AppError(404, 'NOT_FOUND', 'OAuth session not found or expired.');
  });

  // Retrieve authenticated user's Twitch profile (auto-refreshes token if needed)
  app.get('/twitch/me', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);

    const [account] = await db
      .select()
      .from(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.platform, 'twitch')))
      .limit(1);

    if (!account) {
      throw new AppError(404, 'NOT_FOUND', 'No Twitch account connected for this user.');
    }

    const accessToken = await ensureValidTwitchAccessToken(account.id);
    const profile: TwitchUserProfile = await getTwitchUserProfile(accessToken);

    return sendSuccess(reply, {
      account: toAccountSummary(account),
      profile,
    });
  });

  // Explicitly refresh Twitch access token
  app.post('/twitch/refresh', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);

    const [account] = await db
      .select()
      .from(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.platform, 'twitch')))
      .limit(1);

    if (!account) {
      throw new AppError(404, 'NOT_FOUND', 'No Twitch account connected for this user.');
    }

    if (!account.refreshToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'No Twitch refresh token stored.');
    }

    const refreshed = await refreshTwitchToken(decryptToken(account.refreshToken));
    const tokenExpiresAt = new Date(Date.now() + refreshed.expires_in * 1000);

    const [updated] = await db
      .update(connectedAccounts)
      .set({
        accessToken: encryptToken(refreshed.access_token),
        refreshToken: refreshed.refresh_token
          ? encryptToken(refreshed.refresh_token)
          : account.refreshToken,
        tokenExpiresAt,
        scopes: refreshed.scope ?? account.scopes,
        updatedAt: new Date(),
      })
      .where(eq(connectedAccounts.id, account.id))
      .returning();

    if (!updated) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Failed to update refreshed Twitch tokens.');
    }

    return sendSuccess(reply, {
      account: toAccountSummary(updated),
    });
  });

  // Disconnect Twitch account and revoke token best-effort
  app.delete('/twitch/disconnect', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);

    const [account] = await db
      .select()
      .from(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.platform, 'twitch')))
      .limit(1);

    if (!account) {
      throw new AppError(404, 'NOT_FOUND', 'No Twitch account connected for this user.');
    }

    try {
      await revokeTwitchToken(decryptToken(account.accessToken));
    } catch (error) {
      request.log.warn({ err: error }, 'Failed to revoke Twitch token during disconnect');
    }

    await db.delete(connectedAccounts).where(eq(connectedAccounts.id, account.id));

    return sendSuccess(reply, {
      disconnected: true,
      platform: 'twitch' as const,
    });
  });
}
