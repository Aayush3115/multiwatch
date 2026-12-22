import { pgEnum } from 'drizzle-orm/pg-core';

export const platformEnum = pgEnum('platform', ['twitch', 'kick']);

export const streamerLinkStatusEnum = pgEnum('streamer_link_status', [
  'pending',
  'verified',
  'rejected',
]);

export const webhookStatusEnum = pgEnum('webhook_status', [
  'active',
  'pending',
  'failed',
  'revoked',
]);
