import { createRoot, type Root } from 'react-dom/client';
import { createShadowRootUi, type ShadowRootContentScriptUi } from 'wxt/client';
import { defineContentScript } from 'wxt/sandbox';
import {
  FollowingPanel,
  findFollowingMountAnchor,
  isTwitchFollowingPage,
} from '../features/following/index.js';
import '../features/following/style.css';

const UI_ELEMENT_NAME = 'crosslive-following-panel';
const ANCHOR_RETRY_INTERVAL_MS = 300;
const ANCHOR_MAX_RETRIES = 20;
const ROUTE_CHECK_INTERVAL_MS = 500;

export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    let activeUi: ShadowRootContentScriptUi<Root> | null = null;
    let activeHref = '';
    let mounting = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function clearRetryTimer() {
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    }

    function unmountPanel() {
      clearRetryTimer();
      if (activeUi) {
        activeUi.remove();
        activeUi = null;
      }
    }

    async function mountPanel(attempt = 0) {
      if (mounting || activeUi || !isTwitchFollowingPage(window.location.pathname)) {
        return;
      }

      const anchor = findFollowingMountAnchor();
      if (!anchor) {
        if (attempt < ANCHOR_MAX_RETRIES && !ctx.isInvalid) {
          retryTimer = setTimeout(() => {
            void mountPanel(attempt + 1);
          }, ANCHOR_RETRY_INTERVAL_MS);
        }
        return;
      }

      mounting = true;
      try {
        const ui = await createShadowRootUi(ctx, {
          name: UI_ELEMENT_NAME,
          position: 'inline',
          anchor,
          append: 'first',
          onMount: (container) => {
            const wrapper = document.createElement('div');
            container.append(wrapper);
            const root = createRoot(wrapper);
            root.render(<FollowingPanel />);
            return root;
          },
          onRemove: (root) => {
            root?.unmount();
          },
        });

        if (ctx.isInvalid || !isTwitchFollowingPage(window.location.pathname)) {
          ui.remove();
          return;
        }

        ui.mount();
        activeUi = ui;
      } finally {
        mounting = false;
      }
    }

    function syncRoute() {
      const currentHref = window.location.href;
      if (currentHref === activeHref && (activeUi || !isTwitchFollowingPage(window.location.pathname))) {
        return;
      }
      activeHref = currentHref;

      if (isTwitchFollowingPage(window.location.pathname)) {
        if (!activeUi) {
          void mountPanel();
        }
      } else {
        unmountPanel();
      }
    }

    // Initial check
    syncRoute();

    // Watch for SPA navigation (popstate + lightweight URL check)
    window.addEventListener('popstate', syncRoute);
    const intervalId = window.setInterval(syncRoute, ROUTE_CHECK_INTERVAL_MS);

    ctx.onInvalidated(() => {
      window.removeEventListener('popstate', syncRoute);
      window.clearInterval(intervalId);
      unmountPanel();
    });
  },
});
