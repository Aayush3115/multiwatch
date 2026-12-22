export type Platform = 'twitch' | 'kick';

export interface ExternalAccountRef {
  platform: Platform;
  platformUserId: string;
  username: string;
  displayName: string;
}
