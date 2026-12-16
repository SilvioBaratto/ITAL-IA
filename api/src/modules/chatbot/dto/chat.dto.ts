import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { SavedItemCategory } from '@generated/prisma';

// User geolocation
export const UserLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0),
});

// Request
export const ChatRequestSchema = z.object({
  user_question: z.string().min(1, 'Question is required').max(2000),
  conversation_history: z
    .object({ messages: z.array(z.string().max(5000)).max(50) })
    .optional(),
  region: z.string().optional(),
  user_location: UserLocationSchema.optional(),
  comune_name: z.string().max(200).optional(),
});

// These URLs render back into the client as clickable links/images (see
// frontend markdown.pipe.ts), so restricting the scheme blocks a malicious
// or hallucinated `javascript:`/`data:` value — from the LLM output or
// from injected content in a retrieved KB chunk — from becoming an XSS
// vector once rendered.
const HttpUrlSchema = z.url({ protocol: /^https?$/ });

// Rich response sub-types
export const ImageItemSchema = z.object({
  url: HttpUrlSchema.describe('Image URL'),
  alt: z.string().describe('Alt text in Italian'),
});

export const LinkItemSchema = z.object({
  text: z.string().describe('Link anchor text in Italian'),
  url: HttpUrlSchema.describe('Link URL'),
});

export const MapLinkSchema = z.object({
  place_name: z.string().describe('Name of the place in Italian'),
  address: z.string().describe('Physical address'),
  maps_url: HttpUrlSchema.describe('Google Maps URL'),
});

export const TableDataSchema = z.object({
  title: z.string().describe('Table title in Italian'),
  headers: z.array(z.string()).describe('Column headers'),
  rows: z.array(z.array(z.string())).describe('Table rows'),
});

export const SourceCitationSchema = z.object({
  title: z.string().describe('Source page title'),
  url: HttpUrlSchema.describe('Source URL'),
});

export const ItemCategoryMapSchema = z.object({
  name: z.string().describe('The place, restaurant, museum or item name'),
  category: z
    .enum(SavedItemCategory)
    .describe(
      'One of: RESTAURANT, MUSEUM, EVENT, WINE, EXPERIENCE, PLACE',
    ),
});

// Full rich response
export const RichChatResponseSchema = z.object({
  text: z.string(),
  images: z.array(ImageItemSchema),
  links: z.array(LinkItemSchema),
  map_links: z.array(MapLinkSchema),
  tables: z.array(TableDataSchema),
  sources: z.array(SourceCitationSchema),
  item_categories: z.array(ItemCategoryMapSchema).optional().default([]),
});

// Stream chunk
export const StreamChunkSchema = z.object({
  type: z.enum(['partial', 'complete', 'error']),
  data: RichChatResponseSchema.partial(),
  done: z.boolean(),
});

// Legacy response (backward compat)
export const ChatResponseSchema = z.object({
  answer: z.string(),
});

export class ChatRequestDto extends createZodDto(ChatRequestSchema) {}
export class RichChatResponseDto extends createZodDto(RichChatResponseSchema) {}
export class StreamChunkDto extends createZodDto(StreamChunkSchema) {}
export class ChatResponseDto extends createZodDto(ChatResponseSchema) {}
