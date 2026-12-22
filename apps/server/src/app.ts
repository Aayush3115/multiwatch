import Fastify, { type FastifyInstance } from 'fastify';
import { env } from './config/env.js';
import { authRoutes } from './modules/auth/index.js';
import {
  followingRoutes,
  kickFollowingRoutes,
  kickUserRoutes,
} from './modules/following/index.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { registerCors } from './plugins/cors.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerWebSocket } from './plugins/websocket.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.NODE_ENV !== 'test',
  });

  registerErrorHandler(app);
  await registerCors(app);
  await registerWebSocket(app);
  await app.register(healthRoutes);
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(followingRoutes, { prefix: '/api/following' });
  await app.register(kickFollowingRoutes, { prefix: '/api/following' });
  await app.register(kickUserRoutes, { prefix: '/api/following' });

  return app;
}
