import type { LiveStream } from '@multiwatch/shared';
import { defineBackground } from 'wxt/sandbox';
import { apiClient } from '../services/api/index.js';
import { storage } from '../services/storage/index.js';

const LIVE_CHECK_ALARM = 'crosslive-kick-live-check';
const LIVE_CHECK_INTERVAL_MINUTES = 1;
const MAX_SLUGS_PER_REQUEST = 100;
const KICK_CHANNELS_STORAGE_KEY = 'crosslive.kickChannels';

let checkInProgress = false;

function normalizeSlug(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

async function ensureLiveCheckAlarm(): Promise<void> {
  const alarm = await chrome.alarms.get(LIVE_CHECK_ALARM);
  if (!alarm) {
    chrome.alarms.create(LIVE_CHECK_ALARM, {
      periodInMinutes: LIVE_CHECK_INTERVAL_MINUTES,
    });
  }
}

async function getLiveStreams(slugs: string[]): Promise<LiveStream[]> {
  const batches: string[][] = [];
  for (let i = 0; i < slugs.length; i += MAX_SLUGS_PER_REQUEST) {
    batches.push(slugs.slice(i, i + MAX_SLUGS_PER_REQUEST));
  }

  const results = await Promise.all(
    batches.map((batch) =>
      apiClient.getKickLiveStreams({
        slugs: batch,
        limit: Math.max(batch.length, 20),
      }),
    ),
  );

  return results.flatMap((result) => result.items);
}

async function notifyChannelLive(stream: LiveStream): Promise<void> {
  const slug = normalizeSlug(stream.streamer.username);
  await chrome.notifications.create(`crosslive-kick-live-${slug}`, {
    type: 'basic',
    iconUrl: stream.streamer.avatarUrl ?? chrome.runtime.getURL('/crosslive.svg'),
    title: `${stream.streamer.displayName} is live on Kick`,
    message: stream.title || `@${slug} just went live.`,
    contextMessage: stream.categoryName ?? `@${slug}`,
  });
}

async function checkKickChannels(): Promise<void> {
  if (checkInProgress) return;
  checkInProgress = true;

  try {
    const slugs = Array.from(
      new Set((await storage.getLocalKickChannels()).map(normalizeSlug).filter(Boolean)),
    );
    if (slugs.length === 0) {
      await storage.setKickLiveState({});
      return;
    }

    const [previousState, liveStreams] = await Promise.all([
      storage.getKickLiveState(),
      getLiveStreams(slugs),
    ]);
    const liveBySlug = new Map(
      liveStreams.map((stream) => [normalizeSlug(stream.streamer.username), stream]),
    );
    const nextState: Record<string, boolean> = {};

    for (const slug of slugs) {
      const stream = liveBySlug.get(slug);
      nextState[slug] = Boolean(stream);

      if (previousState?.[slug] === false && stream) {
        await notifyChannelLive(stream);
      }
    }

    await storage.setKickLiveState(nextState);
  } catch (error) {
    console.warn('[CrossLive] Kick live check failed.', error);
  } finally {
    checkInProgress = false;
  }
}

export default defineBackground(() => {
  console.log('[CrossLive] Background service worker initialized.');

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === LIVE_CHECK_ALARM) {
      void checkKickChannels();
    }
  });

  chrome.runtime.onInstalled.addListener(() => {
    void ensureLiveCheckAlarm();
    void checkKickChannels();
  });

  chrome.runtime.onStartup.addListener(() => {
    void ensureLiveCheckAlarm();
    void checkKickChannels();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && KICK_CHANNELS_STORAGE_KEY in changes) {
      void checkKickChannels();
    }
  });

  void ensureLiveCheckAlarm();
  void checkKickChannels();

  chrome.notifications.onClicked.addListener((notificationId) => {
    const prefix = 'crosslive-kick-live-';
    if (!notificationId.startsWith(prefix)) return;

    const slug = notificationId.slice(prefix.length);
    if (slug) {
      void chrome.tabs.create({ url: `https://kick.com/${encodeURIComponent(slug)}` });
    }
  });
});
