import type { LiveStream } from '@multiwatch/shared';
import { PlatformBadge } from '../../components/index.js';
import { formatViewerCount } from './utils.js';

interface LiveStreamCardProps {
  stream: LiveStream;
}

export function LiveStreamCard({ stream }: LiveStreamCardProps) {
  const { streamer } = stream;

  return (
    <a
      href={streamer.channelUrl}
      className="group flex flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/90 text-zinc-100 no-underline transition hover:border-purple-500/60 hover:bg-zinc-900"
    >
      {/* Thumbnail */}
      <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
        {stream.thumbnailUrl ? (
          <img
            src={stream.thumbnailUrl}
            alt={stream.title || `${streamer.displayName} live stream`}
            loading="lazy"
            className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500">
            No preview available
          </div>
        )}

        {/* Top-left LIVE indicator */}
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-red-600/95 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase shadow">
          Live
        </span>

        {/* Top-right platform badge */}
        <div className="absolute top-2 right-2">
          <PlatformBadge platform={stream.platform} />
        </div>

        {/* Bottom-left viewer count */}
        <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 backdrop-blur-sm">
          {formatViewerCount(stream.viewerCount)} viewers
        </span>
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
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-600 text-xs font-bold text-white">
            {streamer.displayName.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-0.5">
          <p
            className="line-clamp-2 text-[13px] leading-snug font-semibold text-zinc-100 group-hover:text-purple-300"
            title={stream.title}
          >
            {stream.title || 'Untitled stream'}
          </p>

          <p className="truncate text-xs text-zinc-300">
            {streamer.displayName}
            {streamer.displayName.toLowerCase() !== streamer.username.toLowerCase() && (
              <span className="ml-1 text-zinc-500">@{streamer.username}</span>
            )}
          </p>

          {stream.categoryName && (
            <p className="truncate text-[11px] text-zinc-400" title={stream.categoryName}>
              {stream.categoryName}
            </p>
          )}
        </div>
      </div>
    </a>
  );
}
