import type { LiveStream, Platform, SavedKickChannel, StreamerProfile } from '@multiwatch/shared';

const FOLLOWING_PATH_PATTERN = /^\/directory\/following(\/.*)?$/i;

export type PlatformFilter = 'all' | Platform;
export type FollowingSortOption = 'live' | 'viewers' | 'platform';

export interface UnifiedFollowingItem {
  key: string;
  platform: Platform;
  isLive: boolean;
  viewerCount: number;
  streamer: StreamerProfile;
  title: string;
  categoryName: string | null;
  thumbnailUrl: string | null;
  startedAt: string | null;
  channelUrl: string;
}

export function isTwitchFollowingPage(pathname: string): boolean {
  return FOLLOWING_PATH_PATTERN.test(pathname);
}

export function formatViewerCount(count: number): string {
  if (count >= 1_000_000) {
    const value = count / 1_000_000;
    return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}M`;
  }

  if (count >= 1_000) {
    const value = count / 1_000;
    return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}K`;
  }

  return String(count);
}

export function findFollowingMountAnchor(): Element | null {
  const selectors = [
    '[data-a-target="root-scroller"]',
    'main [role="region"]',
    'main',
  ];

  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element) {
      return element;
    }
  }

  return null;
}

export interface SidebarMountTarget {
  anchor: Element;
  append: 'first' | 'last' | 'after' | 'before';
}

export function findTwitchSidebarMountTarget(): SidebarMountTarget | null {
  // Insert directly inside Twitch's native "Followed Channels" section so Kick
  // channels appear seamlessly with the Twitch followed channels (before "Show More").
  const followedSection =
    document.querySelector('[aria-label="Followed Channels" i]') ??
    document.querySelector('[data-a-target="followed-channels-section"]') ??
    document.querySelector('.side-nav-section[aria-label*="Followed" i]');

  if (followedSection) {
    // 1. Best target: right before the "Show More" / "Show Less" row inside Followed Channels.
    const showMoreBtn = followedSection.querySelector(
      '[data-a-target="side-nav-show-more-button"], [data-a-target="side-nav-show-less-button"]',
    );
    if (showMoreBtn) {
      let row: Element | null = showMoreBtn;
      while (row?.parentElement && row.parentElement !== followedSection) {
        row = row.parentElement;
      }
      if (row && row !== followedSection) {
        return { anchor: row, append: 'before' };
      }
    }

    // 2. Next best: right after the last actual followed channel card container.
    const cards = followedSection.querySelectorAll('[data-a-target="followed-channel"]');
    const lastCard = cards[cards.length - 1];
    if (lastCard) {
      let row: Element | null = lastCard;
      while (row?.parentElement && row.parentElement !== followedSection) {
        if (row.parentElement.querySelectorAll('[data-a-target="followed-channel"]').length > 1) {
          return { anchor: row, append: 'after' };
        }
        row = row.parentElement;
      }
      if (row && row !== followedSection) {
        return { anchor: row, append: 'after' };
      }
    }

    // 3. Fallback: right after the Followed Channels section (guaranteed visible).
    return { anchor: followedSection, append: 'after' };
  }

  // Signed-out Twitch accounts don't have a Followed Channels section. Mount
  // CrossLive beside the visible Live Channels section so Kick channels are
  // still immediately discoverable without Twitch authentication.
  const liveChannelsSection = document.querySelector(
    '#side-nav [aria-label="Live Channels"], [data-a-target="live-channels-section"]',
  );
  if (liveChannelsSection) {
    return { anchor: liveChannelsSection, append: 'after' };
  }

  // Fallback: append inside the scrollable content of Twitch's left sidebar.
  const sideNavScrollContent =
    document.querySelector('[data-a-target="side-nav-bar"] .simplebar-content') ??
    document.querySelector('#side-nav .simplebar-content') ??
    document.querySelector('nav[aria-label*="Left" i] .simplebar-content');

  if (sideNavScrollContent) {
    return { anchor: sideNavScrollContent, append: 'last' };
  }

  const sideNav =
    document.querySelector('[data-a-target="side-nav-bar"]') ??
    document.querySelector('#side-nav') ??
    document.querySelector('[data-test-selector="side-nav"]');

  if (sideNav) {
    return { anchor: sideNav, append: 'last' };
  }

  return null;
}

export interface TwitchFollowedRow {
  row: Element;
  username: string | null;
  isLive: boolean;
  viewerCount: number;
}

export function findFollowedChannelsSection(): Element | null {
  return (
    document.querySelector('[aria-label="Followed Channels" i]') ??
    document.querySelector('[data-a-target="followed-channels-section"]') ??
    document.querySelector('.side-nav-section[aria-label*="Followed" i]')
  );
}

export function parseViewerCount(raw: string): number {
  const cleaned = raw.trim().replace(/,/g, '').toUpperCase();
  if (!cleaned || cleaned === 'OFFLINE') {
    return 0;
  }

  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*([KM]?)/);
  if (!match) {
    return 0;
  }

  const value = Number.parseFloat(match[1] ?? '0');
  if (!Number.isFinite(value)) {
    return 0;
  }

  const suffix = match[2];
  if (suffix === 'M') {
    return Math.round(value * 1_000_000);
  }
  if (suffix === 'K') {
    return Math.round(value * 1_000);
  }
  return Math.round(value);
}

export function isFollowedSectionExpanded(followedSection: Element): boolean {
  const hasShowMore = Boolean(
    followedSection.querySelector('[data-a-target="side-nav-show-more-button"]'),
  );
  if (hasShowMore) {
    return false;
  }

  // If "Show Less" is visible or there is no "Show More" button, all channels are shown.
  return true;
}

export function isTwitchSidebarCollapsed(followedSection: Element): boolean {
  const sideNav =
    followedSection.closest('[data-a-target="side-nav-bar"]') ??
    followedSection.closest('#side-nav') ??
    followedSection;
  const width = sideNav.getBoundingClientRect().width;
  return width > 0 && width < 140;
}

function extractTwitchUsernameFromLink(link: Element): string | null {
  const href = link.getAttribute('href');
  if (!href) {
    return null;
  }

  try {
    const pathname = href.startsWith('http') ? new URL(href).pathname : href;
    const segment = pathname.split('/').filter(Boolean)[0];
    return segment ? segment.toLowerCase() : null;
  } catch {
    return null;
  }
}

function parseTwitchRowDomViewerCount(row: Element): { isLive: boolean; viewerCount: number } {
  const statusContainer =
    row.querySelector('[data-a-target="side-nav-live-status"]') ??
    row.querySelector('.side-nav-card__live-status');
  const statusText = (statusContainer?.textContent ?? '').trim();

  const isOffline =
    /offline/i.test(statusText) ||
    Boolean(row.querySelector('.side-nav-card__avatar--offline'));

  if (isOffline) {
    return { isLive: false, viewerCount: 0 };
  }

  // Try matching a number inside the status container (handles "12.4K", "1,234", "Live 850", etc.).
  const statusMatch = statusText.match(/(\d[\d.,]*\s*[KM]?)(?!.*\d)/i);
  if (statusMatch?.[1]) {
    return { isLive: true, viewerCount: parseViewerCount(statusMatch[1]) };
  }

  // Fallback: inspect visible spans inside the row from the end (viewer count is usually last).
  const spans = Array.from(row.querySelectorAll('span'));
  for (let i = spans.length - 1; i >= 0; i -= 1) {
    const text = (spans[i]?.textContent ?? '').trim();
    if (/^\d[\d.,]*\s*[KM]?$/i.test(text)) {
      return { isLive: true, viewerCount: parseViewerCount(text) };
    }
    if (/^offline$/i.test(text)) {
      return { isLive: false, viewerCount: 0 };
    }
  }

  // Final fallback: aria-label or full text with "viewers".
  const rowText = (row.getAttribute('aria-label') ?? row.textContent ?? '').trim();
  if (/offline/i.test(rowText)) {
    return { isLive: false, viewerCount: 0 };
  }
  const fallbackMatch = rowText.match(/(\d[\d.,]*\s*[KM]?)\s*viewers?/i);
  if (fallbackMatch?.[1]) {
    return { isLive: true, viewerCount: parseViewerCount(fallbackMatch[1]) };
  }

  return { isLive: true, viewerCount: 0 };
}

export function getTwitchFollowedRows(
  followedSection: Element,
  twitchLiveViewers?: Map<string, number>,
): {
  listContainer: Element | null;
  rows: TwitchFollowedRow[];
} {
  const links = Array.from(
    followedSection.querySelectorAll('[data-a-target="followed-channel"]'),
  );
  if (links.length === 0) {
    return { listContainer: null, rows: [] };
  }

  // Find the nearest common container that holds multiple followed channel rows.
  let listContainer: Element | null = links[0]?.parentElement ?? null;
  if (links.length > 1) {
    let candidate: Element | null = links[0] ?? null;
    while (candidate?.parentElement && candidate.parentElement !== followedSection.parentElement) {
      const parent = candidate.parentElement;
      if (parent.querySelectorAll('[data-a-target="followed-channel"]').length === links.length) {
        listContainer = parent;
        break;
      }
      candidate = parent;
    }
  } else if (listContainer) {
    // Single link: walk up while parent only has this one child wrapper, stop inside followedSection.
    while (
      listContainer.parentElement &&
      listContainer.parentElement !== followedSection &&
      listContainer.children.length === 1
    ) {
      listContainer = listContainer.parentElement;
    }
  }

  if (!listContainer) {
    return { listContainer: null, rows: [] };
  }

  const rows: TwitchFollowedRow[] = [];
  for (const link of links) {
    // Walk up from link to direct child of listContainer.
    let row: Element | null = link;
    while (row?.parentElement && row.parentElement !== listContainer) {
      row = row.parentElement;
    }
    if (!row || row.parentElement !== listContainer) {
      continue;
    }

    const username = extractTwitchUsernameFromLink(link);
    const apiViewerCount = username ? twitchLiveViewers?.get(username) : undefined;

    let isLive: boolean;
    let viewerCount: number;

    if (apiViewerCount !== undefined) {
      isLive = true;
      viewerCount = apiViewerCount;
    } else {
      const parsed = parseTwitchRowDomViewerCount(row);
      isLive = parsed.isLive;
      viewerCount = parsed.viewerCount;
    }

    rows.push({ row, username, isLive, viewerCount });
  }

  return { listContainer, rows };
}

export function twitchStreamToUnifiedItem(stream: LiveStream): UnifiedFollowingItem {
  return {
    key: `twitch:${stream.id}`,
    platform: 'twitch',
    isLive: true,
    viewerCount: stream.viewerCount,
    streamer: stream.streamer,
    title: stream.title,
    categoryName: stream.categoryName,
    thumbnailUrl: stream.thumbnailUrl,
    startedAt: stream.startedAt,
    channelUrl: stream.streamer.channelUrl,
  };
}

export function kickChannelToUnifiedItem(saved: SavedKickChannel): UnifiedFollowingItem {
  const channelUrl =
    saved.profile?.channelUrl ?? `https://kick.com/${encodeURIComponent(saved.kickUsername)}`;
  const streamer: StreamerProfile = saved.profile ?? {
    platform: 'kick',
    platformUserId: saved.streamerId ?? saved.id,
    username: saved.kickUsername,
    displayName: saved.kickUsername,
    avatarUrl: null,
    channelUrl,
  };

  if (saved.isLive && saved.liveStream) {
    return {
      key: `kick:${saved.id}`,
      platform: 'kick',
      isLive: true,
      viewerCount: saved.liveStream.viewerCount,
      streamer: saved.liveStream.streamer,
      title: saved.liveStream.title,
      categoryName: saved.liveStream.categoryName,
      thumbnailUrl: saved.liveStream.thumbnailUrl,
      startedAt: saved.liveStream.startedAt,
      channelUrl: saved.liveStream.streamer.channelUrl || channelUrl,
    };
  }

  return {
    key: `kick:${saved.id}`,
    platform: 'kick',
    isLive: false,
    viewerCount: 0,
    streamer,
    title: 'Offline',
    categoryName: null,
    thumbnailUrl: null,
    startedAt: null,
    channelUrl,
  };
}

export function filterUnifiedItems(
  items: UnifiedFollowingItem[],
  filter: PlatformFilter,
): UnifiedFollowingItem[] {
  if (filter === 'all') {
    return items;
  }
  return items.filter((item) => item.platform === filter);
}

const PLATFORM_SORT_ORDER: Record<Platform, number> = {
  twitch: 0,
  kick: 1,
};

export function sortUnifiedItems(
  items: UnifiedFollowingItem[],
  sort: FollowingSortOption,
): UnifiedFollowingItem[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    if (sort === 'live') {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (a.viewerCount !== b.viewerCount) return b.viewerCount - a.viewerCount;
      return a.streamer.displayName.localeCompare(b.streamer.displayName);
    }

    if (sort === 'viewers') {
      if (a.viewerCount !== b.viewerCount) return b.viewerCount - a.viewerCount;
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      return a.streamer.displayName.localeCompare(b.streamer.displayName);
    }

    // sort === 'platform'
    const platformDiff = PLATFORM_SORT_ORDER[a.platform] - PLATFORM_SORT_ORDER[b.platform];
    if (platformDiff !== 0) return platformDiff;
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    if (a.viewerCount !== b.viewerCount) return b.viewerCount - a.viewerCount;
    return a.streamer.displayName.localeCompare(b.streamer.displayName);
  });

  return sorted;
}
