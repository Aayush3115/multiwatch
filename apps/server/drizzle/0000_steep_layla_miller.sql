CREATE TYPE "public"."platform" AS ENUM('twitch', 'kick');--> statement-breakpoint
CREATE TYPE "public"."streamer_link_status" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."webhook_status" AS ENUM('active', 'pending', 'failed', 'revoked');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "connected_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" "platform" NOT NULL,
	"platform_user_id" text NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"access_token" text NOT NULL,
	"refresh_token" text,
	"token_expires_at" timestamp with time zone,
	"scopes" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "favorite_streamers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"streamer_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "streamer_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"twitch_streamer_id" uuid NOT NULL,
	"kick_streamer_id" uuid NOT NULL,
	"match_confidence" real DEFAULT 0 NOT NULL,
	"status" "streamer_link_status" DEFAULT 'pending' NOT NULL,
	"is_manually_verified" boolean DEFAULT false NOT NULL,
	"verified_by_user_id" uuid,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "streamers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" "platform" NOT NULL,
	"platform_user_id" text NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"channel_url" text,
	"is_live" boolean DEFAULT false NOT NULL,
	"last_seen_live_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_kick_channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"streamer_id" uuid,
	"kick_username" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"show_twitch_following" boolean DEFAULT true NOT NULL,
	"show_kick_following" boolean DEFAULT true NOT NULL,
	"enable_unified_chat" boolean DEFAULT true NOT NULL,
	"show_platform_badges" boolean DEFAULT true NOT NULL,
	"chat_merge_mode" text DEFAULT 'chronological' NOT NULL,
	"default_filter_platform" text DEFAULT 'all' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "webhook_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" "platform" DEFAULT 'kick' NOT NULL,
	"external_subscription_id" text NOT NULL,
	"event_type" text NOT NULL,
	"broadcaster_user_id" text NOT NULL,
	"streamer_id" uuid,
	"status" "webhook_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone,
	"last_event_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connected_accounts" ADD CONSTRAINT "connected_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite_streamers" ADD CONSTRAINT "favorite_streamers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite_streamers" ADD CONSTRAINT "favorite_streamers_streamer_id_streamers_id_fk" FOREIGN KEY ("streamer_id") REFERENCES "public"."streamers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streamer_links" ADD CONSTRAINT "streamer_links_twitch_streamer_id_streamers_id_fk" FOREIGN KEY ("twitch_streamer_id") REFERENCES "public"."streamers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streamer_links" ADD CONSTRAINT "streamer_links_kick_streamer_id_streamers_id_fk" FOREIGN KEY ("kick_streamer_id") REFERENCES "public"."streamers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streamer_links" ADD CONSTRAINT "streamer_links_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_kick_channels" ADD CONSTRAINT "user_kick_channels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_kick_channels" ADD CONSTRAINT "user_kick_channels_streamer_id_streamers_id_fk" FOREIGN KEY ("streamer_id") REFERENCES "public"."streamers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_subscriptions" ADD CONSTRAINT "webhook_subscriptions_streamer_id_streamers_id_fk" FOREIGN KEY ("streamer_id") REFERENCES "public"."streamers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "connected_accounts_platform_user_uidx" ON "connected_accounts" USING btree ("platform","platform_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "connected_accounts_user_platform_uidx" ON "connected_accounts" USING btree ("user_id","platform");--> statement-breakpoint
CREATE INDEX "connected_accounts_user_id_idx" ON "connected_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "connected_accounts_username_idx" ON "connected_accounts" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_streamers_user_streamer_uidx" ON "favorite_streamers" USING btree ("user_id","streamer_id");--> statement-breakpoint
CREATE INDEX "favorite_streamers_user_id_idx" ON "favorite_streamers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "favorite_streamers_streamer_id_idx" ON "favorite_streamers" USING btree ("streamer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "streamer_links_pair_uidx" ON "streamer_links" USING btree ("twitch_streamer_id","kick_streamer_id");--> statement-breakpoint
CREATE INDEX "streamer_links_twitch_id_idx" ON "streamer_links" USING btree ("twitch_streamer_id");--> statement-breakpoint
CREATE INDEX "streamer_links_kick_id_idx" ON "streamer_links" USING btree ("kick_streamer_id");--> statement-breakpoint
CREATE INDEX "streamer_links_status_idx" ON "streamer_links" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "streamers_platform_user_uidx" ON "streamers" USING btree ("platform","platform_user_id");--> statement-breakpoint
CREATE INDEX "streamers_username_idx" ON "streamers" USING btree ("username");--> statement-breakpoint
CREATE INDEX "streamers_is_live_idx" ON "streamers" USING btree ("is_live");--> statement-breakpoint
CREATE UNIQUE INDEX "user_kick_channels_user_username_uidx" ON "user_kick_channels" USING btree ("user_id","kick_username");--> statement-breakpoint
CREATE INDEX "user_kick_channels_user_id_idx" ON "user_kick_channels" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_kick_channels_streamer_id_idx" ON "user_kick_channels" USING btree ("streamer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_subscriptions_external_id_uidx" ON "webhook_subscriptions" USING btree ("platform","external_subscription_id");--> statement-breakpoint
CREATE INDEX "webhook_subscriptions_event_type_idx" ON "webhook_subscriptions" USING btree ("event_type");--> statement-breakpoint
CREATE INDEX "webhook_subscriptions_broadcaster_idx" ON "webhook_subscriptions" USING btree ("broadcaster_user_id");--> statement-breakpoint
CREATE INDEX "webhook_subscriptions_status_idx" ON "webhook_subscriptions" USING btree ("status");