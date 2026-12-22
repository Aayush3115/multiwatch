import {
  addKickChannelSchema,
  type LiveStream,
  type SavedKickChannel,
  type StreamerProfile,
} from '@multiwatch/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { streamers, userKickChannels } from '../../db/schema/index.js';
import {
  getKickChannelBySlug,
  getKickChannelsBySlugs,
  getKickLiveStreamBySlug,
  getKickLiveStreams,
  normalizeKickSlug,
} from '../../services/kick/index.js';
import { AppError, sendSuccess } from '../../utils/http.js';
import { getRequestUserId } from '../../utils/request.js';

const refreshQuerySchema = z.object({
  refresh: z
    .enum(['true', 'false', '1', '0'])
    .transform((value) => value === 'true' || value === '1')
    .optional(),
});

const idParamsSchema = z.object({
  id: z.string().uuid(),
});

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? (error as { code?: unknown }).code : undefined;
  if (code === '23505') return true;
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
  return Boolean(cause && typeof cause === 'object' && 'code' in cause && (cause as { code?: unknown }).code === '23505');
}

function buildFallbackProfile(
  streamer: {
    platformUserId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    channelUrl: string | null;
  } | null,
  kickUsername: string,
): StreamerProfile | null {
  if (!streamer) return null;
  return {
    platform: 'kick',
    platformUserId: streamer.platformUserId,
    username: streamer.username || kickUsername,
    displayName: streamer.displayName || kickUsername,
    avatarUrl: streamer.avatarUrl,
    channelUrl: streamer.channelUrl ?? `https://kick.com/${encodeURIComponent(kickUsername)}`,
  };
}

export async function kickUserRoutes(app: FastifyInstance): Promise<void> {
  // List user's saved Kick channels enriched with live/offline status from Kick API
  app.get('/kick/saved', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);
    const { refresh } = refreshQuerySchema.parse(request.query);

    const rows = await db
      .select({
        saved: userKickChannels,
        streamer: streamers,
      })
      .from(userKickChannels)
      .leftJoin(streamers, eq(userKickChannels.streamerId, streamers.id))
      .where(eq(userKickChannels.userId, userId))
      .orderBy(desc(userKickChannels.createdAt));

    if (rows.length === 0) {
      return sendSuccess(reply, { items: [] as SavedKickChannel[] });
    }

    const slugs = rows.map((row) => row.saved.kickUsername);
    let profileBySlug = new Map<string, StreamerProfile>();
    let liveBySlug = new Map<string, LiveStream>();

    try {
      const [profiles, liveResult] = await Promise.all([
        getKickChannelsBySlugs(slugs, { refresh }),
        getKickLiveStreams({
          slugs,
          limit: Math.max(slugs.length, 20),
          refresh,
        }),
      ]);

      profileBySlug = new Map(profiles.map((p) => [normalizeKickSlug(p.username), p]));
      liveBySlug = new Map(
        liveResult.items.map((stream) => [normalizeKickSlug(stream.streamer.username), stream]),
      );
    } catch (error) {
      request.log.warn(
        { err: error },
        'Failed to enrich saved Kick channels with live Kick API data',
      );
    }

    const items: SavedKickChannel[] = rows.map(({ saved, streamer }) => {
      const slug = normalizeKickSlug(saved.kickUsername);
      const liveStream = liveBySlug.get(slug) ?? null;
      const profile =
        profileBySlug.get(slug) ??
        liveStream?.streamer ??
        buildFallbackProfile(streamer, saved.kickUsername);

      return {
        id: saved.id,
        userId: saved.userId,
        streamerId: saved.streamerId,
        kickUsername: saved.kickUsername,
        notes: saved.notes,
        profile,
        isLive: liveStream !== null,
        liveStream,
        createdAt: saved.createdAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      };
    });

    return sendSuccess(reply, { items });
  });

  // Validate and save a Kick channel to UserKickChannel (prevents duplicates)
  app.post('/kick/saved', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);
    const body = addKickChannelSchema.parse(request.body);
    const slug = normalizeKickSlug(body.slug);

    if (!slug) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A valid Kick channel username is required.');
    }

    const [existing] = await db
      .select({ id: userKickChannels.id })
      .from(userKickChannels)
      .where(and(eq(userKickChannels.userId, userId), eq(userKickChannels.kickUsername, slug)))
      .limit(1);

    if (existing) {
      throw new AppError(409, 'CONFLICT', `Kick channel "${slug}" is already saved.`);
    }

    const profile = await getKickChannelBySlug(slug);
    const canonicalSlug = normalizeKickSlug(profile.username);

    let liveStream: LiveStream | null = null;
    try {
      liveStream = await getKickLiveStreamBySlug(canonicalSlug);
    } catch {
      // Live status enrichment is best-effort during add.
    }

    // Upsert Kick streamer record so userKickChannels.streamerId links cleanly
    const [upsertedStreamer] = await db
      .insert(streamers)
      .values({
        platform: 'kick',
        platformUserId: profile.platformUserId,
        username: canonicalSlug,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        channelUrl: profile.channelUrl,
        isLive: liveStream !== null,
        lastSeenLiveAt: liveStream ? new Date() : null,
      })
      .onConflictDoUpdate({
        target: [streamers.platform, streamers.platformUserId],
        set: {
          username: canonicalSlug,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          channelUrl: profile.channelUrl,
          isLive: liveStream !== null,
          ...(liveStream ? { lastSeenLiveAt: new Date() } : {}),
          updatedAt: new Date(),
        },
      })
      .returning({ id: streamers.id });

    let created;
    try {
      [created] = await db
        .insert(userKickChannels)
        .values({
          userId,
          streamerId: upsertedStreamer?.id ?? null,
          kickUsername: canonicalSlug,
          notes: body.notes ?? null,
        })
        .returning();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, 'CONFLICT', `Kick channel "${canonicalSlug}" is already saved.`);
      }
      throw error;
    }

    if (!created) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Failed to save Kick channel.');
    }

    const result: SavedKickChannel = {
      id: created.id,
      userId: created.userId,
      streamerId: created.streamerId,
      kickUsername: created.kickUsername,
      notes: created.notes,
      profile,
      isLive: liveStream !== null,
      liveStream,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };

    return sendSuccess(reply, result, 201);
  });

  // Remove a saved Kick channel for the authenticated user
  app.delete('/kick/saved/:id', async (request, reply) => {
    const userId = getRequestUserId(request.headers, request.query);
    const { id } = idParamsSchema.parse(request.params);

    const [deleted] = await db
      .delete(userKickChannels)
      .where(and(eq(userKickChannels.id, id), eq(userKickChannels.userId, userId)))
      .returning({ id: userKickChannels.id });

    if (!deleted) {
      throw new AppError(404, 'NOT_FOUND', 'Saved Kick channel not found.');
    }

    return sendSuccess(reply, {
      removed: true,
      id: deleted.id,
    });
  });
}
