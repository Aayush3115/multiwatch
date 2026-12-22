import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError, sendError } from '../utils/http.js';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => {
    void sendError(reply, 404, 'NOT_FOUND', `Route ${request.method} ${request.url} not found`);
  });

  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    if (error instanceof AppError) {
      void sendError(reply, error.statusCode, error.code, error.message, error.details);
      return;
    }

    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        path: issue.path.join('.') || undefined,
        message: issue.message,
      }));
      void sendError(reply, 400, 'VALIDATION_ERROR', 'Request validation failed', details);
      return;
    }

    const statusCode =
      'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;

    if (statusCode >= 500) {
      request.log.error(error);
      void sendError(reply, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
      return;
    }

    const code =
      statusCode === 401
        ? 'UNAUTHORIZED'
        : statusCode === 403
          ? 'FORBIDDEN'
          : statusCode === 404
            ? 'NOT_FOUND'
            : statusCode === 409
              ? 'CONFLICT'
              : 'VALIDATION_ERROR';

    void sendError(reply, statusCode, code, error.message);
  });
}
