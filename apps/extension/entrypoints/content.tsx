import { defineContentScript } from 'wxt/sandbox';

export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  main() {
    console.log('[CrossLive] Content script loaded on Twitch.');
  },
});
