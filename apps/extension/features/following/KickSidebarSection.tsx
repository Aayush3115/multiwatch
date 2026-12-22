import type { SavedKickChannel } from '@multiwatch/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../services/api/index.js';
import { storage } from '../../services/storage/index.js';
import { formatViewerCount } from './utils.js';

const USER_ID_STORAGE_KEY = 'crosslive.userId';
const KICK_UPDATED_STORAGE_KEY = 'crosslive.kickChannelsUpdatedAt';
const COLLAPSED_WIDTH_THRESHOLD_PX = 140;
const AUTO_REFRESH_INTERVAL_MS = 60_000;

function KickIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-label="Kick"
      className={className}
    >
      <path
        d="M3 2h6v6h2.5V5.5H14V3h7v6h-2.5v2.5H16v1h2.5V15H21v6h-7v-2.5h-2.5V16H9v6H3V2Z"
        fill="#53fc18"
      />
    </svg>
  );
}

export function KickSidebarSection() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [channels, setChannels] = useState<SavedKickChannel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchChannels = useCallback(async (targetUserId: string, refresh = false) => {
    setError(null);

    try {
      const result = await apiClient.getSavedKickChannels(targetUserId, { refresh });
      setChannels(result.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Kick channels.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Track Twitch sidebar expanded/collapsed state via container width
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const update = (width: number) => {
      setIsCollapsed(width > 0 && width < COLLAPSED_WIDTH_THRESHOLD_PX);
    };

    update(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        update(entry.contentRect.width);
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Hydrate userId and listen for popup auth / Kick channel updates
  useEffect(() => {
    let active = true;

    async function hydrate() {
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

    void hydrate();

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;

      if (USER_ID_STORAGE_KEY in changes) {
        const nextUserId = (changes[USER_ID_STORAGE_KEY]?.newValue as string | undefined) ?? null;
        setUserId(nextUserId);
        return;
      }

      if (KICK_UPDATED_STORAGE_KEY in changes) {
        void storage.getUserId().then((currentUserId) => {
          if (currentUserId) {
            void fetchChannels(currentUserId, true);
          }
        });
      }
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
  }, [fetchChannels]);

  useEffect(() => {
    if (!authChecked) return;

    if (!userId) {
      setChannels([]);
      setError(null);
      return;
    }

    setLoading(true);
    void fetchChannels(userId, false);

    const intervalId = window.setInterval(() => {
      void fetchChannels(userId, true);
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [authChecked, userId, fetchChannels]);

  const sortedChannels = useMemo(() => {
    return [...channels].sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      const viewersA = a.liveStream?.viewerCount ?? 0;
      const viewersB = b.liveStream?.viewerCount ?? 0;
      if (viewersA !== viewersB) return viewersB - viewersA;
      const nameA = a.profile?.displayName ?? a.kickUsername;
      const nameB = b.profile?.displayName ?? b.kickUsername;
      return nameA.localeCompare(nameB);
    });
  }, [channels]);

  if (!authChecked || !userId || (!loading && !error && sortedChannels.length === 0)) {
    return <div ref={containerRef} className="w-full" />;
  }

  return (
    <div ref={containerRef} className="w-full text-[#efeff1]">
      {loading && sortedChannels.length === 0 ? (
        !isCollapsed && (
          <div className="space-y-1 px-2.5 py-1">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2.5 py-1">
                <div className="h-[30px] w-[30px] shrink-0 animate-pulse rounded-full bg-white/10" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-white/10" />
                  <div className="h-2 w-1/2 animate-pulse rounded bg-white/10" />
                </div>
              </div>
            ))}
          </div>
        )
      ) : error && sortedChannels.length === 0 ? (
        !isCollapsed && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-[#adadb8]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <KickIcon className="h-2.5 w-2.5 shrink-0" />
              Kick unavailable
            </span>
            <button
              type="button"
              onClick={() => void fetchChannels(userId, true)}
              className="shrink-0 cursor-pointer font-medium text-[#53fc18] hover:underline"
            >
              Retry
            </button>
          </div>
        )
      ) : (
        <ul className="m-0 list-none p-0">
          {sortedChannels.map((item) => {
            const displayName = item.profile?.displayName ?? item.kickUsername;
            const avatarUrl = item.profile?.avatarUrl ?? null;
            const channelUrl =
              item.profile?.channelUrl ??
              `https://kick.com/${encodeURIComponent(item.kickUsername)}`;
            const viewerCount = item.liveStream?.viewerCount ?? 0;
            const categoryName = item.liveStream?.categoryName ?? null;
            const tooltip = item.isLive
              ? `${displayName} (Kick) · Live · ${formatViewerCount(viewerCount)} viewers${
                  categoryName ? ` · ${categoryName}` : ''
                }`
              : `${displayName} (Kick) · Offline`;

            return (
              <li key={item.id}>
                <a
                  href={channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={tooltip}
                  className={`flex h-[42px] items-center gap-2.5 no-underline transition hover:bg-white/10 ${
                    isCollapsed ? 'justify-center px-0' : 'px-2.5'
                  }`}
                >
                  {/* Avatar with Kick icon badge */}
                  <div className="relative shrink-0">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={displayName}
                        loading="lazy"
                        className={`h-[30px] w-[30px] rounded-full object-cover ${
                          item.isLive ? '' : 'opacity-60 grayscale-[35%]'
                        }`}
                      />
                    ) : (
                      <div
                        className={`flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#1f2937] text-xs font-bold text-[#53fc18] ring-1 ring-[#53fc18]/40 ${
                          item.isLive ? '' : 'opacity-60'
                        }`}
                      >
                        {displayName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <span
                      className="absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#0e0e10] ring-1 ring-[#0e0e10]"
                      aria-hidden="true"
                    >
                      <KickIcon className="h-2.5 w-2.5" />
                    </span>
                  </div>

                  {/* Name, category, viewer count (hidden when sidebar is collapsed) */}
                  {!isCollapsed && (
                    <>
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="m-0 flex items-center gap-1 truncate text-[13px] font-semibold text-[#dedee3]">
                          <span className="truncate">{displayName}</span>
                          <KickIcon className="h-2.5 w-2.5 shrink-0" />
                        </p>
                        <p className="m-0 truncate text-[12px] text-[#adadb8]">
                          {item.isLive ? categoryName ?? 'Kick Live' : 'Offline'}
                        </p>
                      </div>

                      {item.isLive ? (
                        <div className="flex shrink-0 items-center gap-1.5 text-[12px] text-[#dedee3]">
                          <span className="h-2 w-2 rounded-full bg-[#eb0400]" aria-hidden="true" />
                          <span>{formatViewerCount(viewerCount)}</span>
                        </div>
                      ) : (
                        <span className="shrink-0 text-[12px] text-[#adadb8]">Offline</span>
                      )}
                    </>
                  )}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
