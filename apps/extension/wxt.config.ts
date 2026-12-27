import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type WxtViteConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: {
    name: 'CrossLive',
    description: 'Unify Twitch and Kick live following and chat inside Twitch.',
    version: '0.1.0',
    permissions: ['storage', 'alarms', 'notifications'],
    host_permissions: ['https://multiwatch.onrender.com/*', 'http://localhost:3001/*'],
  },
  vite: () => ({
    // Cast avoids hoisted vs WXT-bundled Vite type mismatch for @tailwindcss/vite.
    plugins: [tailwindcss() as NonNullable<WxtViteConfig['plugins']>[number]],
  }),
});
