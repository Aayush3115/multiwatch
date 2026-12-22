import type { LiveStream, SavedKickChannel } from '@multiwatch/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlatformBadge } from '../../components/index.js';
import { ApiClientError, apiClient } from '../../services/api/index.js';
import { storage } from '../../services/storage/index.js';
import { UnifiedStreamCard } from './UnifiedStreamCard.js';
import {
  filterUnifiedItems,
  kickChannelToUnifiedItem,
  sortUnifiedItems,
  twitchStreamToUnifiedItem,
  type FollowingSortOption,
  type PlatformFilter,
} from './utils.js';

const LIVE_PAGE_LIMIT = 12;
const CHANNELS_PAGE_LIMIT = 20;
const USER_ID_STORAGE_KEY = 'crosslive.userId';

interface TwitchState {
  streams: LiveStream[];
  totalFollowed: number | null;
  cursor: string | null;
  hasMore: boolean;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string | null;
}

interface KickState {
  channels: SavedKickChannel[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
}

const INITIAL_TWITCH_STATE: TwitchState = {
  streams: [],
  totalFollowed: null,
  cursor: null,
  hasMore: false,
  loading: false,
  refreshing: false,
  loadingMore: false,
  error: null,
};

const INITIAL_KICK_STATE: KickState = {
  channels: [],
  loading: false,
  refreshing: false,
  error: null,
};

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

function StreamGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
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

const FILTER_OPTIONS: Array<{ value: PlatformFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'twitch', label: 'Twitch' },
  { value: 'kick', label: 'Kick' },
];

export function FollowingPanel() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [twitch, setTwitch] = useState<TwitchState>(INITIAL_TWITCH_STATE);
  const [kick, setKick] = useState<KickState>(INITIAL_KICK_STATE);

  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [sortBy, setSortBy] = useState<FollowingSortOption>('live');
  const [collapsed, setCollapsed] = useState(false);

  const fetchTwitch = useCallback(async (targetUserId: string, refresh = false) => {
    setTwitch((prev) => ({
      ...prev,
      loading: !refresh && prev.streams.length === 0,
      refreshing: refresh || prev.streams.length > 0,
      error: null,
    }));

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

      setTwitch({
        streams: liveResult.items,
        totalFollowed: channelsResult.pagination.total ?? channelsResult.items.length,
        cursor: liveResult.pagination.cursor,
        hasMore: liveResult.pagination.hasMore,
        loading: false,
        refreshing: false,
        loadingMore: false,
        error: null,
      });
    } catch (err) {
      const message =
        err instanceof ApiClientError && err.status === 401
          ? 'Twitch session expired. Reconnect in the CrossLive popup.'
          : err instanceof ApiClientError && err.status === 404
            ? 'No Twitch account connected. Connect in the CrossLive popup.'
            : err instanceof Error
              ? err.message
              : 'Unable to load Twitch live streams.';

      setTwitch((prev) => ({
        ...prev,
        loading: false,
        refreshing: false,
        loadingMore: false,
        error: message,
      }));
    }
  }, []);

  const fetchKick = useCallback(async (targetUserId: string, refresh = false) => {
    setKick((prev) => ({
      ...prev,
      loading: !refresh && prev.channels.length === 0,
      refreshing: refresh || prev.channels.length > 0,
      error: null,
    }));

    try {
      const result = await apiClient.getSavedKickChannels(targetUserId, { refresh });
      setKick({
        channels: result.items,
        loading: false,
        refreshing: false,
        error: null,
      });
    } catch (err) {
      setKick((prev) => ({
        ...prev,
        loading: false,
        refreshing: false,
        error: err instanceof Error ? err.message : 'Unable to load saved Kick channels.',
      }));
    }
  }, []);

  const refreshAll = useCallback(
    async (targetUserId: string) => {
      await Promise.all([fetchTwitch(targetUserId, true), fetchKick(targetUserId, true)]);
    },
    [fetchTwitch, fetchKick],
  );

  const handleLoadMoreTwitch = useCallback(async () => {
    if (!userId || !twitch.cursor || twitch.loadingMore) return;

    setTwitch((prev) => ({ ...prev, loadingMore: true, error: null }));

    try {
      const nextPage = await apiClient.getLiveFollowedTwitchStreams(userId, {
        limit: LIVE_PAGE_LIMIT,
        cursor: twitch.cursor,
      });

      setTwitch((prev) => ({
        ...prev,
        streams: mergeStreamsById(prev.streams, nextPage.items),
        cursor: nextPage.pagination.cursor,
        hasMore: nextPage.pagination.hasMore,
        loadingMore: false,
      }));
    } catch (err) {
      setTwitch((prev) => ({
        ...prev,
        loadingMore: false,
        error: err instanceof Error ? err.message : 'Unable to load more Twitch streams.',
      }));
    }
  }, [userId, twitch.cursor, twitch.loadingMore]);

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
      setTwitch(INITIAL_TWITCH_STATE);
      setKick(INITIAL_KICK_STATE);
      return;
    }

    void fetchTwitch(userId, false);
    void fetchKick(userId, false);
  }, [authChecked, userId, fetchTwitch, fetchKick]);

  const allItems = useMemo(() => {
    const twitchItems = twitch.streams.map(twitchStreamToUnifiedItem);
    const kickItems = kick.channels.map(kickChannelToUnifiedItem);
    return [...twitchItems, ...kickItems];
  }, [twitch.streams, kick.channels]);

  const visibleItems = useMemo(
    () => sortUnifiedItems(filterUnifiedItems(allItems, platformFilter), sortBy),
    [allItems, platformFilter, sortBy],
  );

  const counts = useMemo(
    () => ({
      all: allItems.length,
      twitch: twitch.streams.length,
      kick: kick.channels.length,
      live: allItems.filter((item) => item.isLive).length,
    }),
    [allItems, twitch.streams.length, kick.channels.length],
  );

  const isAnyRefreshing = twitch.refreshing || kick.refreshing;
  const isInitialLoading =
    (platformFilter === 'all' && twitch.loading && kick.loading && allItems.length === 0) ||
    (platformFilter === 'twitch' && twitch.loading && twitch.streams.length === 0) ||
    (platformFilter === 'kick' && kick.loading && kick.channels.length === 0);

  if (!authChecked) {
    return null;
  }

  const showTwitchError = Boolean(twitch.error) && platformFilter !== 'kick';
  const showKickError = Boolean(kick.error) && platformFilter !== 'twitch';

  const emptyMessage =
    platformFilter === 'twitch'
      ? 'None of your followed Twitch channels are live right now.'
      : platformFilter === 'kick'
        ? 'No Kick channels saved yet. Add Kick channels from the CrossLive popup.'
        : 'No live Twitch streams or saved Kick channels to display yet.';

  return (
    <section
      aria-label="CrossLive Unified Following"
      className="mx-4 mt-4 mb-2 rounded-xl border border-zinc-800 bg-[#18181b]/95 p-4 text-zinc-100 shadow-sm sm:mx-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold tracking-tight text-white">CrossLive</h2>
          <PlatformBadge platform="twitch" />
          <PlatformBadge platform="kick" />
          {userId && (
            <span className="text-xs text-zinc-400">
              {counts.live} live
              {twitch.totalFollowed !== null ? ` · ${twitch.totalFollowed} Twitch` : ''}
              {kick.channels.length > 0 ? ` · ${kick.channels.length} Kick` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {userId && (
            <button
              type="button"
              onClick={() => void refreshAll(userId)}
              disabled={isAnyRefreshing}
              className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
            >
              {isAnyRefreshing ? 'Refreshing…' : 'Refresh'}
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

      {/* Controls: Filters & Sort */}
      {!collapsed && userId && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/70 p-0.5">
            {FILTER_OPTIONS.map((option) => {
              const active = platformFilter === option.value;
              const count = counts[option.value];
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setPlatformFilter(option.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? option.value === 'twitch'
                        ? 'bg-purple-600 text-white'
                        : option.value === 'kick'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-700 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {option.label}
                  <span className="ml-1.5 text-[10px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-1.5 text-xs text-zinc-400">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as FollowingSortOption)}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 focus:border-purple-500 focus:outline-none"
            >
              <option value="live">Live status</option>
              <option value="viewers">Viewer count</option>
              <option value="platform">Platform</option>
            </select>
          </label>
        </div>
      )}

      {/* Body */}
      {!collapsed && (
        <div className="mt-3 space-y-2.5">
          {!userId ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-300">
              Connect your Twitch account in the CrossLive extension popup to view your unified
              Twitch &amp; Kick following feed.
            </div>
          ) : (
            <>
              {/* Independent per-platform error banners */}
              {showTwitchError && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs text-purple-200">
                  <span>Twitch: {twitch.error}</span>
                  <button
                    type="button"
                    onClick={() => void fetchTwitch(userId, true)}
                    className="rounded border border-purple-400/40 px-2 py-0.5 font-medium text-purple-100 hover:bg-purple-500/20"
                  >
                    Retry
                  </button>
                </div>
              )}

              {showKickError && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <span>Kick: {kick.error}</span>
                  <button
                    type="button"
                    onClick={() => void fetchKick(userId, true)}
                    className="rounded border border-emerald-400/40 px-2 py-0.5 font-medium text-emerald-100 hover:bg-emerald-500/20"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Content area */}
              {isInitialLoading ? (
                <StreamGridSkeleton />
              ) : visibleItems.length === 0 ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-5 text-center">
                  <p className="text-sm font-medium text-zinc-200">{emptyMessage}</p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Click Refresh to check for updates.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {visibleItems.map((item) => (
                      <UnifiedStreamCard key={item.key} item={item} />
                    ))}
                  </div>

                  {platformFilter !== 'kick' && twitch.hasMore && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => void handleLoadMoreTwitch()}
                        disabled={twitch.loadingMore}
                        className="rounded-md border border-zinc-700 bg-zinc-800 px-4 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
                      >
                        {twitch.loadingMore ? 'Loading more Twitch…' : 'Load more Twitch streams'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
