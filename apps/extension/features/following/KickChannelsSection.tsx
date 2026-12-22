import type { SavedKickChannel, StreamerProfile } from '@multiwatch/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, apiClient } from '../../services/api/index.js';
import { storage } from '../../services/storage/index.js';
import { formatViewerCount } from './utils.js';

const USER_ID_STORAGE_KEY = 'crosslive.userId';

function normalizeSlugInput(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

export function KickChannelsSection() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [channels, setChannels] = useState<SavedKickChannel[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<StreamerProfile | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const fetchSavedChannels = useCallback(async (targetUserId: string, refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setListError(null);

    try {
      const data = await apiClient.getSavedKickChannels(targetUserId, { refresh });
      setChannels(data.items);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Unable to load saved Kick channels.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrateUser() {
      try {
        const storedUserId = await storage.getUserId();
        if (active) {
          setUserId(storedUserId);
          setAuthChecked(true);
        }
      } catch {
        if (active) {
          setAuthChecked(true);
        }
      }
    }

    void hydrateUser();

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local' || !(USER_ID_STORAGE_KEY in changes)) return;
      const nextUserId = (changes[USER_ID_STORAGE_KEY]?.newValue as string | undefined) ?? null;
      setUserId(nextUserId);
    };

    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(handleStorageChange);
    }

    return () => {
      active = false;
      if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(handleStorageChange);
      }
    };
  }, []);

  useEffect(() => {
    if (!authChecked) return;

    if (!userId) {
      setChannels([]);
      setListError(null);
      setSearchResult(null);
      setSearchError(null);
      return;
    }

    void fetchSavedChannels(userId, false);
  }, [authChecked, userId, fetchSavedChannels]);

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    const slug = normalizeSlugInput(searchInput);
    if (!slug) {
      setSearchError('Enter a Kick channel username.');
      return;
    }

    setSearching(true);
    setSearchError(null);
    setSearchResult(null);

    try {
      const profile = await apiClient.getKickChannel(slug);
      setSearchResult(profile);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setSearchError(`Kick channel "${slug}" was not found.`);
      } else {
        setSearchError(err instanceof Error ? err.message : 'Unable to search Kick channel.');
      }
    } finally {
      setSearching(false);
    }
  }

  async function handleAdd(slug: string) {
    if (!userId || adding) return;

    setAdding(true);
    setSearchError(null);

    try {
      const created = await apiClient.addSavedKickChannel(userId, { slug });
      setChannels((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      setSearchResult(null);
      setSearchInput('');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setSearchError(`Kick channel "${normalizeSlugInput(slug)}" is already saved.`);
      } else {
        setSearchError(err instanceof Error ? err.message : 'Unable to add Kick channel.');
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(id: string) {
    if (!userId || removingId) return;

    setRemovingId(id);
    setListError(null);

    try {
      await apiClient.removeSavedKickChannel(userId, id);
      setChannels((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Unable to remove Kick channel.');
    } finally {
      setRemovingId(null);
    }
  }

  const isAlreadySaved = searchResult
    ? channels.some(
        (item) => normalizeSlugInput(item.kickUsername) === normalizeSlugInput(searchResult.username),
      )
    : false;

  if (!authChecked) {
    return null;
  }

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-300">Kick Channels</p>
        {userId && (
          <button
            type="button"
            onClick={() => void fetchSavedChannels(userId, true)}
            disabled={loading || refreshing}
            className="text-[11px] font-medium text-emerald-400 transition hover:text-emerald-300 disabled:opacity-50"
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
      </div>

      {!userId ? (
        <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
          Connect Twitch above to save and track your Kick channels.
        </p>
      ) : (
        <div className="mt-2 space-y-2.5">
          {/* Search form */}
          <form onSubmit={(e) => void handleSearch(e)} className="flex gap-1.5">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (searchError) setSearchError(null);
              }}
              placeholder="Search Kick username…"
              className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={searching || !searchInput.trim()}
              className="shrink-0 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {searching ? '…' : 'Find'}
            </button>
          </form>

          {searchError && <p className="text-[11px] text-red-400">{searchError}</p>}

          {/* Search preview result */}
          {searchResult && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2">
              {searchResult.avatarUrl ? (
                <img
                  src={searchResult.avatarUrl}
                  alt={searchResult.displayName}
                  className="h-7 w-7 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                  {searchResult.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-zinc-100">
                  {searchResult.displayName}
                </p>
                <p className="truncate text-[11px] text-emerald-300">@{searchResult.username}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleAdd(searchResult.username)}
                disabled={adding || isAlreadySaved}
                className="shrink-0 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {isAlreadySaved ? 'Saved' : adding ? 'Adding…' : 'Add'}
              </button>
            </div>
          )}

          {/* Saved channels list */}
          {loading ? (
            <p className="py-1 text-xs text-zinc-500">Loading saved Kick channels…</p>
          ) : listError ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-300">
              <span className="truncate">{listError}</span>
              <button
                type="button"
                onClick={() => void fetchSavedChannels(userId, true)}
                className="shrink-0 font-medium underline hover:text-red-200"
              >
                Retry
              </button>
            </div>
          ) : channels.length === 0 ? (
            <p className="py-1 text-[11px] text-zinc-500">
              No Kick channels saved yet. Search a username above to add one.
            </p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
              {channels.map((item) => {
                const displayName = item.profile?.displayName ?? item.kickUsername;
                const avatarUrl = item.profile?.avatarUrl ?? null;
                const channelUrl =
                  item.profile?.channelUrl ??
                  `https://kick.com/${encodeURIComponent(item.kickUsername)}`;

                return (
                  <li
                    key={item.id}
                    className="flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/70 p-2"
                  >
                    <a
                      href={channelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 flex-1 items-center gap-2 no-underline"
                    >
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={displayName}
                          className="h-7 w-7 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600/80 text-xs font-bold text-white">
                          {displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-medium text-zinc-100">
                            {displayName}
                          </p>
                          {item.isLive ? (
                            <span className="shrink-0 rounded bg-red-600/90 px-1 py-px text-[9px] font-bold tracking-wide text-white uppercase">
                              Live
                            </span>
                          ) : (
                            <span className="shrink-0 rounded bg-zinc-800 px-1 py-px text-[9px] font-medium text-zinc-400">
                              Offline
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[10px] text-zinc-400">
                          {item.isLive && item.liveStream
                            ? `${formatViewerCount(item.liveStream.viewerCount)} viewers${
                                item.liveStream.categoryName
                                  ? ` · ${item.liveStream.categoryName}`
                                  : ''
                              }`
                            : `@${item.kickUsername}`}
                        </p>
                      </div>
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleRemove(item.id)}
                      disabled={removingId === item.id}
                      aria-label={`Remove ${displayName}`}
                      className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 transition hover:border-red-500/50 hover:text-red-300 disabled:opacity-50"
                    >
                      {removingId === item.id ? '…' : 'Remove'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
