import type { Platform } from '@multiwatch/shared';
import { PlatformBadge } from '../../components/index.js';
import { formatViewerCount, type UnifiedFollowingItem } from './utils.js';

interface UnifiedStreamCardProps {
  item: UnifiedFollowingItem;
}

const CARD_HOVER_BORDER: Record<Platform, string> = {
  twitch: 'hover:border-purple-500/60',
  kick: 'hover:border-emerald-500/60',
};

const TITLE_HOVER_COLOR: Record<Platform, string> = {
  twitch: 'group-hover:text-purple-300',
  kick: 'group-hover:text-emerald-300',
};

const AVATAR_FALLBACK_BG: Record<Platform, string> = {
  twitch: 'bg-purple-600',
  kick: 'bg-emerald-600',
};

export function UnifiedStreamCard({ item }: UnifiedStreamCardProps) {
  const { streamer, isLive, platform } = item;
  const isExternal = platform !== 'twitch';

  return (
    <a
      href={item.channelUrl}
      {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`group flex flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/90 text-zinc-100 no-underline transition hover:bg-zinc-900 ${CARD_HOVER_BORDER[platform]} ${
        isLive ? '' : 'opacity-85 hover:opacity-100'
      }`}
    >
      {/* Thumbnail / Preview */}
      <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
        {isLive && item.thumbnailUrl ? (
          <img
            src={item.thumbnailUrl}
            alt={item.title || `${streamer.displayName} live stream`}
            loading="lazy"
            className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-zinc-950 text-xs text-zinc-500">
            <span>{isLive ? 'No preview available' : 'Channel is offline'}</span>
          </div>
        )}

        {/* Top-left status badge */}
        {isLive ? (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-red-600/95 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase shadow">
            Live
          </span>
        ) : (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-zinc-800/95 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-300 uppercase">
            Offline
          </span>
        )}

        {/* Top-right platform badge */}
        <div className="absolute top-2 right-2">
          <PlatformBadge platform={platform} />
        </div>

        {/* Bottom-left viewer count (live only) */}
        {isLive && (
          <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 backdrop-blur-sm">
            {formatViewerCount(item.viewerCount)} viewers
          </span>
        )}
      </div>

      {/* Metadata */}
      <div className="flex items-start gap-2.5 p-2.5">
        {streamer.avatarUrl ? (
          <img
            src={streamer.avatarUrl}
            alt={streamer.displayName}
            loading="lazy"
            className="mt-0.5 h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-zinc-700"
          />
        ) : (
          <div
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${AVATAR_FALLBACK_BG[platform]}`}
          >
            {streamer.displayName.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-0.5">
          <p
            className={`line-clamp-2 text-[13px] leading-snug font-semibold text-zinc-100 ${TITLE_HOVER_COLOR[platform]}`}
            title={isLive ? item.title : `${streamer.displayName} is offline`}
          >
            {isLive ? item.title || 'Untitled stream' : `${streamer.displayName}`}
          </p>

          <p className="truncate text-xs text-zinc-300">
            {isLive ? streamer.displayName : `@${streamer.username}`}
            {isLive && streamer.displayName.toLowerCase() !== streamer.username.toLowerCase() && (
              <span className="ml-1 text-zinc-500">@{streamer.username}</span>
            )}
          </p>

          {isLive && item.categoryName ? (
            <p className="truncate text-[11px] text-zinc-400" title={item.categoryName}>
              {item.categoryName}
            </p>
          ) : (
            !isLive && <p className="text-[11px] text-zinc-500">Offline</p>
          )}
        </div>
      </div>
    </a>
  );
}
