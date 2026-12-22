import { relations } from 'drizzle-orm';
import { boolean, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './users.js';

export const userPreferences = pgTable('user_preferences', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  showTwitchFollowing: boolean('show_twitch_following').default(true).notNull(),
  showKickFollowing: boolean('show_kick_following').default(true).notNull(),
  enableUnifiedChat: boolean('enable_unified_chat').default(true).notNull(),
  showPlatformBadges: boolean('show_platform_badges').default(true).notNull(),
  chatMergeMode: text('chat_merge_mode').default('chronological').notNull(),
  defaultFilterPlatform: text('default_filter_platform').default('all').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(users, {
    fields: [userPreferences.userId],
    references: [users.id],
  }),
}));

export type UserPreference = typeof userPreferences.$inferSelect;
export type NewUserPreference = typeof userPreferences.$inferInsert;
