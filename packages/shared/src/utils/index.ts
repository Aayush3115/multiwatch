import type { Platform } from '../types/index.js';

export function formatPlatformLabel(platform: Platform): string {
  switch (platform) {
    case 'twitch':
      return 'Twitch';
    case 'kick':
      return 'Kick';
  }
}
