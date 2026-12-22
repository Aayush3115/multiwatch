import type { Platform } from '../types/platform.js';

export function formatPlatformLabel(platform: Platform): string {
  switch (platform) {
    case 'twitch':
      return 'Twitch';
    case 'kick':
      return 'Kick';
  }
}

export function isSupportedPlatform(value: string): value is Platform {
  return value === 'twitch' || value === 'kick';
}
