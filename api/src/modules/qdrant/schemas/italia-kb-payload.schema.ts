import { z } from 'zod';

/**
 * Shape of a knowledge-base chunk's payload as written by
 * `scripts/upload-to-qdrant.ts`. Validated on the way out of Qdrant
 * because a payload is externally-controlled data from this service's
 * perspective — a stale index, a partial re-ingestion, or a manual edit in
 * the Qdrant console could hand back a differently-shaped record that
 * would otherwise reach the RAG prompt builder unchecked.
 */
export const ItaliaKBPayloadSchema = z.object({
  chunk_id: z.string(),
  text: z.string(),
  page_title: z.string(),
  page_summary: z.string(),
  category: z.string(),
  region: z.string(),
  comune_name: z.string(),
  province: z.string().nullable(),
  source_url: z.string(),
  source_file: z.string(),
  section_title: z.string(),
  links: z.array(z.object({ text: z.string(), url: z.string() })),
  addresses: z.array(z.string()),
  image_urls: z.array(z.string()),
  opening_hours: z.string().nullable(),
  prices: z.string().nullable(),
  chunk_index: z.number(),
  total_chunks_in_page: z.number(),
});

export type ItaliaKBPayload = z.infer<typeof ItaliaKBPayloadSchema>;
