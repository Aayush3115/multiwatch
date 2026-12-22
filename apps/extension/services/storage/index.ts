const KEYS = {
  userId: 'crosslive.userId',
  pendingTwitchState: 'crosslive.pendingTwitchState',
  kickChannels: 'crosslive.kickChannels',
  kickChannelsUpdatedAt: 'crosslive.kickChannelsUpdatedAt',
} as const;

async function getItem<T>(key: string): Promise<T | null> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const result = await chrome.storage.local.get(key);
    return (result[key] as T | undefined) ?? null;
  }

  return null;
}

async function setItem<T>(key: string, value: T): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [key]: value });
  }
}

async function removeItem(key: string): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.remove(key);
  }
}

export const storage = {
  getUserId: () => getItem<string>(KEYS.userId),
  setUserId: (userId: string) => setItem(KEYS.userId, userId),
  clearUserId: () => removeItem(KEYS.userId),

  getPendingTwitchState: () => getItem<string>(KEYS.pendingTwitchState),
  setPendingTwitchState: (state: string) => setItem(KEYS.pendingTwitchState, state),
  clearPendingTwitchState: () => removeItem(KEYS.pendingTwitchState),

  getLocalKickChannels: async (): Promise<string[]> => {
    const value = await getItem<string[]>(KEYS.kickChannels);
    return Array.isArray(value) ? value : [];
  },
  setLocalKickChannels: (slugs: string[]) => setItem(KEYS.kickChannels, slugs),

  notifyKickChannelsUpdated: () => setItem(KEYS.kickChannelsUpdatedAt, Date.now()),
};
