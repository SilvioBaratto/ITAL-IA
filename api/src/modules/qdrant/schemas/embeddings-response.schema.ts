import { z } from 'zod';

/**
 * Shape of OpenAI's `/v1/embeddings` response actually consumed here (one
 * vector for the single input text sent per call). Validated before use
 * because this is externally-controlled data — a misbehaving model or an
 * OpenAI-compatible gateway could return a differently-shaped body that
 * would otherwise reach `embedding.length` as `undefined` deep inside the
 * dimension check that follows.
 */
export const EmbeddingsResponseSchema = z.object({
  data: z
    .array(
      z.object({
        embedding: z.array(z.number()),
      }),
    )
    .min(1),
});

export type EmbeddingsResponse = z.infer<typeof EmbeddingsResponseSchema>;
