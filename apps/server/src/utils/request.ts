import { z } from 'zod';
import { AppError } from './http.js';

const userIdSchema = z.string().uuid();

export function getRequestUserId(headers: Record<string, unknown>, query: unknown): string {
  const headerValue = headers['x-user-id'];
  const queryUserId =
    query && typeof query === 'object' && 'userId' in query
      ? (query as { userId?: unknown }).userId
      : undefined;

  const raw = typeof headerValue === 'string' ? headerValue : queryUserId;
  const parsed = userIdSchema.safeParse(raw);

  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid userId (UUID) is required.');
  }

  return parsed.data;
}
