import websocket from '@fastify/websocket';
import type { FastifyInstance } from 'fastify';

export async function registerWebSocket(app: FastifyInstance): Promise<void> {
  await app.register(websocket);

  // Placeholder WebSocket endpoint for future real-time features.
  app.get('/ws', { websocket: true }, (socket, request) => {
    request.log.info('WebSocket client connected');

    socket.on('close', () => {
      request.log.info('WebSocket client disconnected');
    });
  });
}
