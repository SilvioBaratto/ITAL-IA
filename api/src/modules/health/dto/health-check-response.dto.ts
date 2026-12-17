import { z } from 'zod';

export const HealthCheckResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  database: z.enum(['connected', 'disconnected']),
  qdrant: z.enum(['connected', 'disconnected']),
});

/** Readiness result for each dependency the chat feature relies on. */
export type HealthCheckResponseDto = z.infer<typeof HealthCheckResponseSchema>;
