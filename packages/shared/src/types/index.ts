export type Platform = 'twitch' | 'kick';

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
}
