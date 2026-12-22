import { relations } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { platformEnum, webhookStatusEnum } from './enums.js';
import { streamers } from './streamers.js';

export const webhookSubscriptions = pgTable(
  'webhook_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    platform: platformEnum('platform').default('kick').notNull(),
    externalSubscriptionId: text('external_subscription_id').notNull(),
    eventType: text('event_type').notNull(),
    broadcasterUserId: text('broadcaster_user_id').notNull(),
    streamerId: uuid('streamer_id').references(() => streamers.id, { onDelete: 'set null' }),
    status: webhookStatusEnum('status').default('pending').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastEventAt: timestamp('last_event_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('webhook_subscriptions_external_id_uidx').on(
      table.platform,
      table.externalSubscriptionId,
    ),
    index('webhook_subscriptions_event_type_idx').on(table.eventType),
    index('webhook_subscriptions_broadcaster_idx').on(table.broadcasterUserId),
    index('webhook_subscriptions_status_idx').on(table.status),
  ],
);

export const webhookSubscriptionsRelations = relations(webhookSubscriptions, ({ one }) => ({
  streamer: one(streamers, {
    fields: [webhookSubscriptions.streamerId],
    references: [streamers.id],
  }),
}));

export type WebhookSubscription = typeof webhookSubscriptions.$inferSelect;
export type NewWebhookSubscription = typeof webhookSubscriptions.$inferInsert;
