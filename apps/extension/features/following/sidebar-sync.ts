import type { LiveStream, StreamerProfile } from '@multiwatch/shared';
import { apiClient } from '../../services/api/index.js';
import { storage } from '../../services/storage/index.js';
import {
  findFollowedChannelsSection,
  findTwitchSidebarMountTarget,
  formatViewerCount,
  getTwitchFollowedRows,
  isFollowedSectionExpanded,
  isTwitchSidebarCollapsed,
} from './utils.js';

const KICK_CHANNELS_STORAGE_KEY = 'crosslive.kickChannels';
const KICK_UPDATED_STORAGE_KEY = 'crosslive.kickChannelsUpdatedAt';
const STYLE_ELEMENT_ID = 'crosslive-kick-sidebar-styles';
const ROW_ATTR = 'data-crosslive-kick-row';
const SECTION_ATTR = 'data-crosslive-kick-section';
const AUTO_REFRESH_INTERVAL_MS = 60_000;
const DOM_SYNC_INTERVAL_MS = 1_500;
const KICK_ICON_PATH =
  'M3 2h6v6h2.5V5.5H14V3h7v6h-2.5v2.5H16v1h2.5V15H21v6h-7v-2.5h-2.5V16H9v6H3V2Z';

interface SidebarKickEntry {
  slug: string;
  profile: StreamerProfile | null;
  isLive: boolean;
  liveStream: LiveStream | null;
}

function normalizeSlug(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

function ensureStylesInjected(): void {
  if (document.getElementById(STYLE_ELEMENT_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    a[${ROW_ATTR}] {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 42px;
      padding: 5px 10px;
      color: #efeff1;
      text-decoration: none;
      box-sizing: border-box;
      width: 100%;
      font-family: Inter, Roobert, "Helvetica Neue", Helvetica, Arial, sans-serif;
      transition: background-color 120ms ease;
    }
    a[${ROW_ATTR}]:hover {
      background-color: rgba(255, 255, 255, 0.1);
      text-decoration: none;
    }
    a[${ROW_ATTR}][data-collapsed="true"] {
      justify-content: center;
      padding: 5px 0;
    }
    a[${ROW_ATTR}] .cl-avatar-wrap {
      position: relative;
      width: 30px;
      height: 30px;
      flex-shrink: 0;
    }
    a[${ROW_ATTR}] .cl-avatar {
      width: 30px;
      height: 30px;
      border-radius: 9999px;
      object-fit: cover;
      display: block;
    }
    a[${ROW_ATTR}] .cl-avatar--fallback {
      display: flex;
      align-items: center;
      justify-content: center;
      background-color: #1f2937;
      color: #53fc18;
      font-size: 12px;
      font-weight: 700;
      box-shadow: inset 0 0 0 1px rgba(83, 252, 24, 0.4);
    }
    a[${ROW_ATTR}][data-live="false"] .cl-avatar {
      opacity: 0.6;
      filter: grayscale(35%);
    }
    a[${ROW_ATTR}] .cl-kick-badge {
      position: absolute;
      right: -2px;
      bottom: -2px;
      width: 14px;
      height: 14px;
      border-radius: 9999px;
      background-color: #0e0e10;
      box-shadow: 0 0 0 1px #0e0e10;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    a[${ROW_ATTR}] .cl-meta {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      line-height: 1.2;
    }
    a[${ROW_ATTR}] .cl-name-row {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      font-size: 13px;
      font-weight: 600;
      color: #dedee3;
    }
    a[${ROW_ATTR}] .cl-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    a[${ROW_ATTR}] .cl-sub {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12px;
      color: #adadb8;
    }
    a[${ROW_ATTR}] .cl-status {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
      font-size: 12px;
      color: #dedee3;
    }
    a[${ROW_ATTR}] .cl-status--offline {
      color: #adadb8;
    }
    a[${ROW_ATTR}] .cl-live-dot {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background-color: #eb0400;
      flex-shrink: 0;
    }
    [${SECTION_ATTR}] {
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      margin-top: 6px;
      padding-top: 5px;
    }
    [${SECTION_ATTR}] .cl-section-heading {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 5px 10px;
      color: #adadb8;
      font: 600 11px Inter, Roobert, "Helvetica Neue", Helvetica, Arial, sans-serif;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    [${SECTION_ATTR}][data-collapsed="true"] .cl-section-heading {
      justify-content: center;
      padding-right: 0;
      padding-left: 0;
    }
    [${SECTION_ATTR}] .cl-section-heading-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `;

  document.head.appendChild(style);
}

function createKickSvg(size: number): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.flexShrink = '0';

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', KICK_ICON_PATH);
  path.setAttribute('fill', '#53fc18');
  svg.appendChild(path);

  return svg;
}

function createKickRowElement(item: SidebarKickEntry, collapsed: boolean): HTMLAnchorElement {
  const displayName = item.profile?.displayName ?? item.slug;
  const avatarUrl = item.profile?.avatarUrl ?? null;
  const channelUrl =
    item.profile?.channelUrl ?? `https://kick.com/${encodeURIComponent(item.slug)}`;
  const viewerCount = item.liveStream?.viewerCount ?? 0;
  const categoryName = item.liveStream?.categoryName ?? null;

  const anchor = document.createElement('a');
  anchor.href = channelUrl;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.setAttribute(ROW_ATTR, item.slug);
  anchor.setAttribute('data-live', item.isLive ? 'true' : 'false');
  anchor.setAttribute('data-collapsed', collapsed ? 'true' : 'false');
  anchor.title = item.isLive
    ? `${displayName} (Kick) · Live · ${formatViewerCount(viewerCount)} viewers${
        categoryName ? ` · ${categoryName}` : ''
      }`
    : `${displayName} (Kick) · Offline`;

  const avatarWrap = document.createElement('div');
  avatarWrap.className = 'cl-avatar-wrap';

  if (avatarUrl) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = displayName;
    img.loading = 'lazy';
    img.className = 'cl-avatar';
    avatarWrap.appendChild(img);
  } else {
    const fallback = document.createElement('div');
    fallback.className = 'cl-avatar cl-avatar--fallback';
    fallback.textContent = displayName.slice(0, 1).toUpperCase();
    avatarWrap.appendChild(fallback);
  }

  const badge = document.createElement('span');
  badge.className = 'cl-kick-badge';
  badge.setAttribute('aria-hidden', 'true');
  badge.appendChild(createKickSvg(9));
  avatarWrap.appendChild(badge);

  anchor.appendChild(avatarWrap);

  if (!collapsed) {
    const meta = document.createElement('div');
    meta.className = 'cl-meta';

    const nameRow = document.createElement('div');
    nameRow.className = 'cl-name-row';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'cl-name';
    nameSpan.textContent = displayName;
    nameRow.appendChild(nameSpan);
    nameRow.appendChild(createKickSvg(10));

    const sub = document.createElement('div');
    sub.className = 'cl-sub';
    sub.textContent = item.isLive ? (categoryName ?? 'Kick Live') : 'Offline';

    meta.appendChild(nameRow);
    meta.appendChild(sub);
    anchor.appendChild(meta);

    const status = document.createElement('div');
    if (item.isLive) {
      status.className = 'cl-status';
      const dot = document.createElement('span');
      dot.className = 'cl-live-dot';
      dot.setAttribute('aria-hidden', 'true');
      const count = document.createElement('span');
      count.textContent = formatViewerCount(viewerCount);
      status.appendChild(dot);
      status.appendChild(count);
    } else {
      status.className = 'cl-status cl-status--offline';
      status.textContent = 'Offline';
    }
    anchor.appendChild(status);
  }

  return anchor;
}

function clearInjectedRows(): void {
  const sections = document.querySelectorAll(`[${SECTION_ATTR}]`);
  for (const section of sections) {
    section.remove();
  }

  const existing = document.querySelectorAll(`[${ROW_ATTR}]`);
  for (const node of existing) {
    node.remove();
  }
}

function createStandaloneKickSection(
  entries: SidebarKickEntry[],
  collapsed: boolean,
): HTMLElement {
  const section = document.createElement('section');
  section.setAttribute(SECTION_ATTR, 'true');
  section.setAttribute('aria-label', 'CrossLive Kick channels');
  section.setAttribute('data-collapsed', collapsed ? 'true' : 'false');

  const heading = document.createElement('div');
  heading.className = 'cl-section-heading';
  heading.title = 'CrossLive Kick channels';
  heading.appendChild(createKickSvg(12));

  if (!collapsed) {
    const label = document.createElement('span');
    label.className = 'cl-section-heading-label';
    label.textContent = 'Kick channels';
    heading.appendChild(label);
  }

  section.appendChild(heading);
  for (const entry of entries) {
    section.appendChild(createKickRowElement(entry, collapsed));
  }

  return section;
}

function mountStandaloneKickSection(
  entries: SidebarKickEntry[],
  mountTarget: NonNullable<ReturnType<typeof findTwitchSidebarMountTarget>>,
): void {
  const collapsed = isTwitchSidebarCollapsed(mountTarget.anchor);
  const section = createStandaloneKickSection(entries, collapsed);

  switch (mountTarget.append) {
    case 'first':
      mountTarget.anchor.prepend(section);
      break;
    case 'after':
      mountTarget.anchor.after(section);
      break;
    case 'before':
      mountTarget.anchor.before(section);
      break;
    default:
      mountTarget.anchor.append(section);
      break;
  }
}

export function startKickSidebarSync(): () => void {
  let disposed = false;
  let slugs: string[] = [];
  let entries: SidebarKickEntry[] = [];
  let refreshTimer: number | null = null;
  let isSyncing = false;
  let observer: MutationObserver | null = null;
  let observedSection: Element | null = null;
  let syncQueued = false;

  function sortKickEntries(list: SidebarKickEntry[]): SidebarKickEntry[] {
    return [...list].sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      const viewersA = a.liveStream?.viewerCount ?? 0;
      const viewersB = b.liveStream?.viewerCount ?? 0;
      if (viewersA !== viewersB) return viewersB - viewersA;
      const nameA = a.profile?.displayName ?? a.slug;
      const nameB = b.profile?.displayName ?? b.slug;
      return nameA.localeCompare(nameB);
    });
  }

  function renderInterleavedRows(): void {
    if (disposed || isSyncing) {
      return;
    }

    isSyncing = true;
    try {
      clearInjectedRows();

      if (entries.length === 0) {
        return;
      }

      const followedSection = findFollowedChannelsSection();
      const mountTarget = followedSection ? null : findTwitchSidebarMountTarget();
      const observerTarget = followedSection ?? mountTarget?.anchor ?? null;
      if (!observerTarget) {
        return;
      }

      ensureStylesInjected();

      if (observedSection !== observerTarget) {
        observer?.disconnect();
        observedSection = observerTarget;
        observer = new MutationObserver((mutations) => {
          const hasExternalMutation = mutations.some((m) => {
            const target = m.target;
            if (
              target instanceof Element &&
              (target.closest(`[${ROW_ATTR}]`) || target.closest(`[${SECTION_ATTR}]`))
            ) {
              return false;
            }
            const addedNodes = Array.from(m.addedNodes);
            const removedNodes = Array.from(m.removedNodes);
            return [...addedNodes, ...removedNodes].some(
              (node) =>
                !(
                  node instanceof Element &&
                  (node.hasAttribute(ROW_ATTR) || node.hasAttribute(SECTION_ATTR))
                ),
            );
          });
          if (hasExternalMutation) {
            scheduleSync();
          }
        });
        observer.observe(observerTarget, { childList: true, subtree: true });
      }

      const sorted = sortKickEntries(entries);
      if (!followedSection) {
        mountStandaloneKickSection(sorted, mountTarget!);
        return;
      }

      const expanded = isFollowedSectionExpanded(followedSection);
      const collapsed = isTwitchSidebarCollapsed(followedSection);
      const { listContainer, rows: twitchRows } = getTwitchFollowedRows(followedSection);

      const liveKick = sorted.filter((c) => c.isLive);
      const offlineKick = expanded ? sorted.filter((c) => !c.isLive) : [];

      if (listContainer && twitchRows.length > 0) {
        // Interleave live Kick channels with Twitch rows ordered by viewership descending.
        const insertionGroups = new Map<Element | 'end', HTMLAnchorElement[]>();

        for (const kick of liveKick) {
          const kickViewers = kick.liveStream?.viewerCount ?? 0;
          const targetTwitch = twitchRows.find(
            (tw) => !tw.isLive || tw.viewerCount < kickViewers,
          );
          const key: Element | 'end' = targetTwitch ? targetTwitch.row : 'end';
          const group = insertionGroups.get(key) ?? [];
          group.push(createKickRowElement(kick, collapsed));
          insertionGroups.set(key, group);
        }

        // Append offline Kick channels at the bottom only when "Show More" is expanded.
        if (offlineKick.length > 0) {
          const endGroup = insertionGroups.get('end') ?? [];
          for (const kick of offlineKick) {
            endGroup.push(createKickRowElement(kick, collapsed));
          }
          insertionGroups.set('end', endGroup);
        }

        for (const [key, nodes] of insertionGroups) {
          if (key === 'end') {
            continue;
          }
          for (const node of nodes) {
            listContainer.insertBefore(node, key);
          }
        }

        const endNodes = insertionGroups.get('end');
        if (endNodes && endNodes.length > 0) {
          const lastTwitchRow = twitchRows[twitchRows.length - 1]?.row;
          const insertBeforeNode = lastTwitchRow ? lastTwitchRow.nextSibling : null;
          for (const node of endNodes) {
            listContainer.insertBefore(node, insertBeforeNode);
          }
        }
        return;
      }

      // Fallback when Twitch hasn't rendered any followed channel rows yet.
      const toRender = [...liveKick, ...offlineKick];
      if (toRender.length === 0) {
        return;
      }

      const showMoreBtn = followedSection.querySelector(
        '[data-a-target="side-nav-show-more-button"], [data-a-target="side-nav-show-less-button"]',
      );
      if (showMoreBtn) {
        let row: Element | null = showMoreBtn;
        while (row?.parentElement && row.parentElement !== followedSection) {
          row = row.parentElement;
        }
        if (row?.parentElement) {
          for (const kick of toRender) {
            row.parentElement.insertBefore(createKickRowElement(kick, collapsed), row);
          }
          return;
        }
      }

      for (const kick of toRender) {
        followedSection.appendChild(createKickRowElement(kick, collapsed));
      }
    } finally {
      isSyncing = false;
    }
  }

  function scheduleSync(): void {
    if (disposed || syncQueued) {
      return;
    }
    syncQueued = true;
    window.setTimeout(() => {
      syncQueued = false;
      renderInterleavedRows();
    }, 120);
  }

  async function fetchKickEntries(targetSlugs: string[], refresh = false): Promise<void> {
    if (targetSlugs.length === 0) {
      entries = [];
      clearInjectedRows();
      return;
    }

    try {
      const [profilesResult, liveResult] = await Promise.all([
        apiClient.getKickChannels(targetSlugs, { refresh }),
        apiClient.getKickLiveStreams({
          slugs: targetSlugs,
          limit: Math.max(targetSlugs.length, 20),
          refresh,
        }),
      ]);

      if (disposed) {
        return;
      }

      const profileBySlug = new Map(
        profilesResult.items.map((p) => [normalizeSlug(p.username), p]),
      );
      const liveBySlug = new Map(
        liveResult.items.map((s) => [normalizeSlug(s.streamer.username), s]),
      );

      entries = targetSlugs.map((rawSlug) => {
        const key = normalizeSlug(rawSlug);
        const liveStream = liveBySlug.get(key) ?? null;
        const profile = profileBySlug.get(key) ?? liveStream?.streamer ?? null;
        return {
          slug: key,
          profile,
          isLive: liveStream !== null,
          liveStream,
        };
      });

      renderInterleavedRows();
    } catch {
      // Keep previously rendered rows intact on transient errors.
    }
  }

  function restartRefreshTimer(): void {
    if (refreshTimer !== null) {
      window.clearInterval(refreshTimer);
      refreshTimer = null;
    }

    if (slugs.length > 0) {
      refreshTimer = window.setInterval(() => {
        void fetchKickEntries(slugs, true);
      }, AUTO_REFRESH_INTERVAL_MS);
    }
  }

  const handleStorageChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local' || disposed) {
      return;
    }

    if (KICK_CHANNELS_STORAGE_KEY in changes) {
      const next = changes[KICK_CHANNELS_STORAGE_KEY]?.newValue;
      slugs = Array.isArray(next) ? (next as string[]) : [];
      restartRefreshTimer();
      void fetchKickEntries(slugs, true);
      return;
    }

    if (KICK_UPDATED_STORAGE_KEY in changes && slugs.length > 0) {
      void fetchKickEntries(slugs, true);
    }
  };

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener(handleStorageChange);
  }

  void storage.getLocalKickChannels().then((storedSlugs) => {
    if (disposed) {
      return;
    }
    slugs = storedSlugs;
    restartRefreshTimer();
    if (slugs.length > 0) {
      void fetchKickEntries(slugs, false);
    }
  });

  const domCheckInterval = window.setInterval(() => {
    if (disposed || entries.length === 0) {
      return;
    }
    const followedSection = findFollowedChannelsSection();
    const currentTarget = followedSection ?? findTwitchSidebarMountTarget()?.anchor ?? null;
    if (
      currentTarget !== observedSection ||
      (followedSection
        ? document.querySelectorAll(`[${ROW_ATTR}]`).length === 0
        : document.querySelector(`[${SECTION_ATTR}]`) === null)
    ) {
      renderInterleavedRows();
    }
  }, DOM_SYNC_INTERVAL_MS);

  return () => {
    disposed = true;
    observer?.disconnect();
    window.clearInterval(domCheckInterval);
    if (refreshTimer !== null) {
      window.clearInterval(refreshTimer);
    }
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.removeListener(handleStorageChange);
    }
    clearInjectedRows();
  };
}
