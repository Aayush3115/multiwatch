import { extensionEnv } from '../../config/env.js';

export function getWebSocketUrl(): string {
  return extensionEnv.wsUrl;
}
