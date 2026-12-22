import type { HealthResponse } from '@multiwatch/shared';
import type { FastifyInstance } from 'fastify';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return {
      status: 'ok',
      service: 'multiwatch-server',
      timestamp: new Date().toISOString(),
    };
  });
}
