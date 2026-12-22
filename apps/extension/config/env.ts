const isProd = import.meta.env.PROD;

const DEFAULT_API_URL = isProd ? 'https://multiwatch.onrender.com' : 'http://localhost:3001';
const DEFAULT_WS_URL = isProd ? 'wss://multiwatch.onrender.com/ws' : 'ws://localhost:3001/ws';

export const extensionEnv = {
  apiUrl: import.meta.env.WXT_API_URL || DEFAULT_API_URL,
  wsUrl: import.meta.env.WXT_WS_URL || DEFAULT_WS_URL,
} as const;
