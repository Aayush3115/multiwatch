import type { HealthData } from '@multiwatch/shared';
import type { FastifyInstance } from 'fastify';
import { env } from '../../config/env.js';
import { sendSuccess } from '../../utils/http.js';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async (_request, reply) => {
    const data: HealthData = {
      status: 'ok',
      service: 'multiwatch-server',
      environment: env.NODE_ENV,
    };
    return sendSuccess(reply, data);
  });
}
