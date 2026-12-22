import type { FollowedChannel, LiveStream } from '@multiwatch/shared';
import { useCallback, useEffect, useState } from 'react';
import { PlatformBadge } from '../../components/index.js';
import { ApiClientError, apiClient } from '../../services/api/index.js';
import { storage } from '../../services/storage/index.js';
import { LiveStreamCard } from './LiveStreamCard.js';

const LIVE_PAGE_LIMIT = 12;
const CHANNELS_PAGE_LIMIT = 20;
const USER_ID_STORAGE_KEY = 'crosslive.userId';

function mergeStreamsById(existing: LiveStream[], incoming: LiveStream[]): LiveStream[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const stream of incoming) {
    if (!seen.has(stream.id)) {
      seen.add(stream.id);
      merged.push(stream);
    }
  }
  return merged;
}

function StreamGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/70"
        >
          <div className="aspect-video w-full animate-pulse bg-zinc-800" />
          <div className="flex gap-2.5 p-2.5">
            <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-zinc-800" />
            <div className="flex-1 space-y-2 py-0.5">
              <div className="h-3 w-4/5 animate-pulse rounded bg-zinc-800" />
              <div className="h-2.5 w-1/2 animate-pulse rounded bg-zinc-800" />
              <div className="h-2.5 w-1/3 animate-pulse rounded bg-zinc-800" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function FollowingPanel() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [channels, setChannels] = useState<FollowedChannel[]>([]);
  const [totalFollowed, setTotalFollowed] = useState<number | null>(null);

  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  const fetchInitialData = useCallback(async (targetUserId: string, refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [liveResult, channelsResult] = await Promise.all([
        apiClient.getLiveFollowedTwitchStreams(targetUserId, {
          limit: LIVE_PAGE_LIMIT,
          refresh,
        }),
        apiClient.getFollowedTwitchChannels(targetUserId, {
          limit: CHANNELS_PAGE_LIMIT,
          refresh,
        }),
      ]);

      setStreams(liveResult.items);
      setCursor(liveResult.pagination.cursor);
      setHasMore(liveResult.pagination.hasMore);

      setChannels(channelsResult.items);
      setTotalFollowed(channelsResult.pagination.total ?? channelsResult.items.length);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 404)) {
        setError(
          err.status === 401
            ? 'Your Twitch session expired. Reconnect in the CrossLive popup.'
            : 'No Twitch account connected. Connect your account in the CrossLive popup.',
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load followed Twitch streams from CrossLive.',
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const handleLoadMore = useCallback(async () => {
    if (!userId || !cursor || loadingMore) return;

    setLoadingMore(true);
    setError(null);

    try {
      const nextPage = await apiClient.getLiveFollowedTwitchStreams(userId, {
        limit: LIVE_PAGE_LIMIT,
        cursor,
      });

      setStreams((prev) => mergeStreamsById(prev, nextPage.items));
      setCursor(nextPage.pagination.cursor);
      setHasMore(nextPage.pagination.hasMore);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load more live streams. Please try again.',
      );
    } finally {
      setLoadingMore(false);
    }
  }, [userId, cursor, loadingMore]);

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
      setStreams([]);
      setChannels([]);
      setTotalFollowed(null);
      setCursor(null);
      setHasMore(false);
      setError(null);
      return;
    }

    void fetchInitialData(userId, false);
  }, [authChecked, userId, fetchInitialData]);

  if (!authChecked) {
    return null;
  }

  const followedCount = totalFollowed ?? channels.length;

  return (
    <section
      aria-label="CrossLive Followed Streams"
      className="mx-4 mt-4 mb-2 rounded-xl border border-zinc-800 bg-[#18181b]/95 p-4 text-zinc-100 shadow-sm sm:mx-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-bold tracking-tight text-white">CrossLive</h2>
          <PlatformBadge platform="twitch" />
          {userId && !loading && (
            <span className="text-xs text-zinc-400">
              {streams.length} live
              {followedCount > 0 ? ` · ${followedCount} following` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {userId && (
            <button
              type="button"
              onClick={() => void fetchInitialData(userId, true)}
              disabled={loading || refreshing}
              className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            {collapsed ? 'Expand' : 'Hide'}
          </button>
        </div>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="mt-3">
          {!userId ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-300">
              Connect your Twitch account in the CrossLive extension popup to see your live followed
              streamers here.
            </div>
          ) : loading ? (
            <StreamGridSkeleton />
          ) : error && streams.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void fetchInitialData(userId, true)}
                className="rounded-md border border-red-400/40 bg-red-500/20 px-2.5 py-1 font-medium text-red-100 transition hover:bg-red-500/30"
              >
                Retry
              </button>
            </div>
          ) : streams.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-5 text-center">
              <p className="text-sm font-medium text-zinc-200">
                None of your followed Twitch channels are live right now.
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {followedCount > 0
                  ? `Checking ${followedCount} followed channel${followedCount === 1 ? '' : 's'}.`
                  : 'Check back later or click Refresh to update.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {streams.map((stream) => (
                  <LiveStreamCard key={stream.id} stream={stream} />
                ))}
              </div>

              {error && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => void handleLoadMore()}
                    className="rounded border border-red-400/40 px-2 py-0.5 font-medium text-red-100 hover:bg-red-500/20"
                  >
                    Retry
                  </button>
                </div>
              )}

              {hasMore && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => void handleLoadMore()}
                    disabled={loadingMore}
                    className="rounded-md border border-zinc-700 bg-zinc-800 px-4 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading more…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
