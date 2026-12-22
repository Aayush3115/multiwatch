import cors from '@fastify/cors';
import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';

function isAllowedTwitchOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'twitch.tv' || parsed.hostname.endsWith('.twitch.tv'))
    );
  } catch {
    return false;
  }
}

export async function registerCors(app: FastifyInstance): Promise<void> {
  // Support Chrome Private Network Access preflight when Twitch content script calls localhost API
  app.addHook('onSend', async (request, reply, payload) => {
    if (request.headers['access-control-request-private-network'] === 'true') {
      reply.header('Access-Control-Allow-Private-Network', 'true');
    }
    return payload;
  });

  await app.register(cors, {
    origin: (origin, callback) => {
      // Allow requests without an Origin header (curl, server-to-server, Postman)
      if (!origin) {
        callback(null, true);
        return;
      }

      // Allow Chrome extension origins during local development
      if (origin.startsWith('chrome-extension://')) {
        callback(null, true);
        return;
      }

      // Allow requests originating from Twitch pages (content script)
      if (isAllowedTwitchOrigin(origin)) {
        callback(null, true);
        return;
      }

      if (env.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${origin} is not allowed by CORS`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-user-id'],
  });
}
