import { randomBytes } from 'node:crypto';
import type { ConnectedAccountSummary, Platform, TwitchUserProfile } from '@multiwatch/shared';

interface StoredState {
  provider: Platform;
  userId?: string;
  expiresAt: number;
}

export interface CompletedOAuthSession {
  provider: Platform;
  account: ConnectedAccountSummary;
  profile: TwitchUserProfile;
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 5 * 60 * 1000;

const stateStore = new Map<string, StoredState>();
const completedSessions = new Map<string, CompletedOAuthSession>();

function pruneExpired(): void {
  const now = Date.now();
  for (const [key, entry] of stateStore) {
    if (entry.expiresAt <= now) {
      stateStore.delete(key);
    }
  }
  for (const [key, entry] of completedSessions) {
    if (entry.expiresAt <= now) {
      completedSessions.delete(key);
    }
  }
}

export function createOAuthState(provider: Platform, userId?: string): string {
  pruneExpired();
  const state = randomBytes(24).toString('base64url');
  stateStore.set(state, {
    provider,
    userId,
    expiresAt: Date.now() + STATE_TTL_MS,
  });

  return state;
}

export function consumeOAuthState(state: string, expectedProvider: Platform): StoredState | null {
  pruneExpired();
  const entry = stateStore.get(state);
  if (!entry) {
    return null;
  }

  stateStore.delete(state);

  if (entry.provider !== expectedProvider || entry.expiresAt <= Date.now()) {
    return null;
  }

  return entry;
}

export function hasPendingOAuthState(state: string, expectedProvider: Platform): boolean {
  pruneExpired();
  const entry = stateStore.get(state);
  return Boolean(entry && entry.provider === expectedProvider && entry.expiresAt > Date.now());
}

export function recordCompletedOAuthSession(
  state: string,
  provider: Platform,
  account: ConnectedAccountSummary,
  profile: TwitchUserProfile,
): void {
  pruneExpired();
  completedSessions.set(state, {
    provider,
    account,
    profile,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
}

export function consumeCompletedOAuthSession(
  state: string,
  expectedProvider: Platform,
): CompletedOAuthSession | null {
  pruneExpired();
  const entry = completedSessions.get(state);
  if (!entry) {
    return null;
  }

  if (entry.provider !== expectedProvider || entry.expiresAt <= Date.now()) {
    completedSessions.delete(state);
    return null;
  }

  completedSessions.delete(state);
  return entry;
}
