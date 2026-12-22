import { z } from 'zod';
import { createApiSuccessSchema } from './api.js';

export const healthDataSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  environment: z.string(),
});

export const healthResponseSchema = createApiSuccessSchema(healthDataSchema);
