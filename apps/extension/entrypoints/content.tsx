import { defineContentScript } from 'wxt/sandbox';
import { startKickSidebarSync } from '../features/following/index.js';

export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],

  main(ctx) {
    const stopSync = startKickSidebarSync();

    ctx.onInvalidated(() => {
      stopSync();
    });
  },
});
