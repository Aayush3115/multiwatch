import { relations } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { connectedAccounts } from './connected-accounts.js';
import { favoriteStreamers, userKickChannels } from './streamers.js';
import { userPreferences } from './user-preferences.js';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').unique(),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email)],
);

export const usersRelations = relations(users, ({ one, many }) => ({
  connectedAccounts: many(connectedAccounts),
  favoriteStreamers: many(favoriteStreamers),
  kickChannels: many(userKickChannels),
  preferences: one(userPreferences, {
    fields: [users.id],
    references: [userPreferences.userId],
  }),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
