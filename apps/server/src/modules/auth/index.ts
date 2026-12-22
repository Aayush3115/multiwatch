import type { FastifyInstance } from 'fastify';
import { twitchAuthRoutes } from './twitch.routes.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  await app.register(twitchAuthRoutes);
  // Future provider routes (e.g., kickAuthRoutes) will be registered here.
}
