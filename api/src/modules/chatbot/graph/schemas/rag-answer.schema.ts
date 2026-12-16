import { z } from 'zod';
import {
  ImageItemSchema,
  LinkItemSchema,
  MapLinkSchema,
  TableDataSchema,
  SourceCitationSchema,
  ItemCategoryMapSchema,
} from '../../dto/chat.dto';

/**
 * Structured output contract for the RAG answer LLM call (LangChain
 * replacement for the BAML `RichChatResponse` class).
 *
 * Field order is load-bearing: downstream streaming code parses partial
 * JSON in this declaration order, so `text` must stay first and the rest
 * must not be reordered.
 */
export const RagAnswerLlmSchema = z.object({
  text: z.string().describe('Main answer in Italian, markdown formatted'),
  images: z.array(ImageItemSchema).describe('Relevant images from sources'),
  links: z.array(LinkItemSchema).describe('Useful links from sources'),
  map_links: z
    .array(MapLinkSchema)
    .describe('Google Maps links for mentioned places'),
  tables: z.array(TableDataSchema).describe('Structured data as tables'),
  sources: z.array(SourceCitationSchema).describe('Source citations'),
  item_categories: z
    .array(ItemCategoryMapSchema)
    .describe(
      'Category for each named item in the response. Use RESTAURANT for ristoranti/bar/osterie, MUSEUM for musei/gallerie/fondazioni, EVENT for eventi/festival/sagre, WINE for cantine/vini/enoteche, EXPERIENCE for tour/esperienze/attività/degustazioni, PLACE as default.',
    ),
});

export type RagAnswerLlm = z.infer<typeof RagAnswerLlmSchema>;
