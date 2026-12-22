export const extensionEnv = {
  apiUrl: import.meta.env.WXT_API_URL || 'http://localhost:3001',
  wsUrl: import.meta.env.WXT_WS_URL || 'ws://localhost:3001/ws',
} as const;
