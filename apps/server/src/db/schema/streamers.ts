import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { platformEnum, streamerLinkStatusEnum } from './enums.js';
import { users } from './users.js';

export const streamers = pgTable(
  'streamers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    platform: platformEnum('platform').notNull(),
    platformUserId: text('platform_user_id').notNull(),
    username: text('username').notNull(),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    channelUrl: text('channel_url'),
    isLive: boolean('is_live').default(false).notNull(),
    lastSeenLiveAt: timestamp('last_seen_live_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('streamers_platform_user_uidx').on(table.platform, table.platformUserId),
    index('streamers_username_idx').on(table.username),
    index('streamers_is_live_idx').on(table.isLive),
  ],
);

export const streamerLinks = pgTable(
  'streamer_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    twitchStreamerId: uuid('twitch_streamer_id')
      .notNull()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    kickStreamerId: uuid('kick_streamer_id')
      .notNull()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    matchConfidence: real('match_confidence').default(0).notNull(),
    status: streamerLinkStatusEnum('status').default('pending').notNull(),
    isManuallyVerified: boolean('is_manually_verified').default(false).notNull(),
    verifiedByUserId: uuid('verified_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('streamer_links_pair_uidx').on(table.twitchStreamerId, table.kickStreamerId),
    index('streamer_links_twitch_id_idx').on(table.twitchStreamerId),
    index('streamer_links_kick_id_idx').on(table.kickStreamerId),
    index('streamer_links_status_idx').on(table.status),
  ],
);

export const favoriteStreamers = pgTable(
  'favorite_streamers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    streamerId: uuid('streamer_id')
      .notNull()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('favorite_streamers_user_streamer_uidx').on(table.userId, table.streamerId),
    index('favorite_streamers_user_id_idx').on(table.userId),
    index('favorite_streamers_streamer_id_idx').on(table.streamerId),
  ],
);

export const userKickChannels = pgTable(
  'user_kick_channels',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    streamerId: uuid('streamer_id').references(() => streamers.id, { onDelete: 'set null' }),
    kickUsername: text('kick_username').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_kick_channels_user_username_uidx').on(table.userId, table.kickUsername),
    index('user_kick_channels_user_id_idx').on(table.userId),
    index('user_kick_channels_streamer_id_idx').on(table.streamerId),
  ],
);

export const streamersRelations = relations(streamers, ({ many }) => ({
  twitchLinks: many(streamerLinks, { relationName: 'twitchStreamer' }),
  kickLinks: many(streamerLinks, { relationName: 'kickStreamer' }),
  favorites: many(favoriteStreamers),
  userKickChannels: many(userKickChannels),
}));

export const streamerLinksRelations = relations(streamerLinks, ({ one }) => ({
  twitchStreamer: one(streamers, {
    fields: [streamerLinks.twitchStreamerId],
    references: [streamers.id],
    relationName: 'twitchStreamer',
  }),
  kickStreamer: one(streamers, {
    fields: [streamerLinks.kickStreamerId],
    references: [streamers.id],
    relationName: 'kickStreamer',
  }),
  verifiedBy: one(users, {
    fields: [streamerLinks.verifiedByUserId],
    references: [users.id],
  }),
}));

export const favoriteStreamersRelations = relations(favoriteStreamers, ({ one }) => ({
  user: one(users, {
    fields: [favoriteStreamers.userId],
    references: [users.id],
  }),
  streamer: one(streamers, {
    fields: [favoriteStreamers.streamerId],
    references: [streamers.id],
  }),
}));

export const userKickChannelsRelations = relations(userKickChannels, ({ one }) => ({
  user: one(users, {
    fields: [userKickChannels.userId],
    references: [users.id],
  }),
  streamer: one(streamers, {
    fields: [userKickChannels.streamerId],
    references: [streamers.id],
  }),
}));

export type Streamer = typeof streamers.$inferSelect;
export type NewStreamer = typeof streamers.$inferInsert;

export type StreamerLink = typeof streamerLinks.$inferSelect;
export type NewStreamerLink = typeof streamerLinks.$inferInsert;

export type FavoriteStreamer = typeof favoriteStreamers.$inferSelect;
export type NewFavoriteStreamer = typeof favoriteStreamers.$inferInsert;

export type UserKickChannel = typeof userKickChannels.$inferSelect;
export type NewUserKickChannel = typeof userKickChannels.$inferInsert;
