import { z } from 'zod';
import { PoiCategory } from '../../../../../generated/prisma/client';

/**
 * Structured output contract for the query-classification LLM call
 * (LangChain replacement for the BAML `QueryClassification` class).
 *
 * Runs before every Qdrant search to narrow retrieval to the relevant
 * slice of the knowledge base: `categories` selects which POI categories
 * to filter on (empty means no filter — search the whole region) and
 * `comune` captures an explicit comune the user named, if any.
 */
export const QueryClassificationSchema = z.object({
  categories: z
    .array(z.enum(PoiCategory))
    .describe(
      'POI categories relevant to the question. Empty array means no category filter — search all categories in the region.',
    ),
  comune: z
    .string()
    .nullable()
    .describe(
      "Specific comune name if the user explicitly mentions one (e.g. 'Trieste', 'Udine'). Null if no comune is mentioned.",
    ),
});

export type QueryClassification = z.infer<typeof QueryClassificationSchema>;
