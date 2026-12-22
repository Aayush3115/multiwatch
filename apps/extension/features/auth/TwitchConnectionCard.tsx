import type { ConnectedAccountSummary } from '@multiwatch/shared';
import { useEffect, useState } from 'react';
import { ApiClientError, apiClient } from '../../services/api/index.js';
import { storage } from '../../services/storage/index.js';

export function TwitchConnectionCard() {
  const [account, setAccount] = useState<ConnectedAccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const pendingState = await storage.getPendingTwitchState();
        if (pendingState) {
          try {
            const session = await apiClient.pollTwitchSession(pendingState);
            if (session.status === 'completed') {
              await storage.setUserId(session.account.userId);
              await storage.clearPendingTwitchState();
              if (active) {
                setAccount(session.account);
                setLoading(false);
              }
              return;
            }
          } catch (err) {
            if (err instanceof ApiClientError && err.status === 404) {
              await storage.clearPendingTwitchState();
            }
          }
        }

        const userId = await storage.getUserId();
        if (userId) {
          try {
            const data = await apiClient.getTwitchProfile(userId);
            if (active) {
              setAccount(data.account);
            }
          } catch (err) {
            if (err instanceof ApiClientError && (err.status === 401 || err.status === 404)) {
              await storage.clearUserId();
            }
          }
        }
      } catch {
        // Backend may not be running locally yet; keep UI calm and usable.
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void hydrate();

    return () => {
      active = false;
    };
  }, []);

  async function handleConnect() {
    setBusy(true);
    setError(null);
    setStatusMessage(null);

    try {
      const existingUserId = (await storage.getUserId()) ?? undefined;
      const { authorizeUrl, state } = await apiClient.startTwitchAuth(existingUserId);
      await storage.setPendingTwitchState(state);

      if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
        await chrome.tabs.create({ url: authorizeUrl });
      } else {
        window.open(authorizeUrl, '_blank', 'noopener,noreferrer');
      }

      setStatusMessage('Complete Twitch sign-in in the new tab, then reopen this popup.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Twitch sign-in.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (!account) return;

    setBusy(true);
    setError(null);
    setStatusMessage(null);

    try {
      await apiClient.disconnectTwitch(account.userId);
      await storage.clearUserId();
      await storage.clearPendingTwitchState();
      setAccount(null);
      setStatusMessage('Twitch account disconnected.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect Twitch account.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="mt-2 text-xs text-zinc-500">Checking Twitch connection…</p>;
  }

  if (account) {
    return (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-2.5 rounded-md border border-purple-500/30 bg-purple-500/10 p-2">
          {account.avatarUrl ? (
            <img
              src={account.avatarUrl}
              alt={account.displayName}
              className="h-7 w-7 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-purple-600 text-xs font-bold text-white">
              {account.displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-zinc-100">{account.displayName}</p>
            <p className="truncate text-[11px] text-purple-300">@{account.username} · Connected</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleDisconnect()}
          disabled={busy}
          className="w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
        >
          {busy ? 'Disconnecting…' : 'Disconnect Twitch'}
        </button>

        {statusMessage && <p className="text-[11px] text-emerald-400">{statusMessage}</p>}
        {error && <p className="text-[11px] text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <button
        type="button"
        onClick={() => void handleConnect()}
        disabled={busy}
        className="w-full rounded-md bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50"
      >
        {busy ? 'Opening Twitch…' : 'Connect Twitch'}
      </button>

      {statusMessage && <p className="text-[11px] text-zinc-400">{statusMessage}</p>}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  );
}
