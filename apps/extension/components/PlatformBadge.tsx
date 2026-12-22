import { formatPlatformLabel, type Platform } from '@multiwatch/shared';

interface PlatformBadgeProps {
  platform: Platform;
}

const PLATFORM_STYLES: Record<Platform, string> = {
  twitch: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  kick: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

const DOT_STYLES: Record<Platform, string> = {
  twitch: 'bg-purple-400',
  kick: 'bg-emerald-400',
};

export function PlatformBadge({ platform }: PlatformBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${PLATFORM_STYLES[platform]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[platform]}`} />
      {formatPlatformLabel(platform)}
    </span>
  );
}
