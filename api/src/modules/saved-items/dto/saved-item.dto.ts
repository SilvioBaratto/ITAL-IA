import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ApiDateTimeSchema } from '../../../common/schemas/api-date-time.schema';

// ── Shared ──────────────────────────────────────────────────────────────────

export const SAVED_ITEM_CATEGORIES = [
  'RESTAURANT',
  'MUSEUM',
  'EVENT',
  'PLACE',
  'WINE',
  'EXPERIENCE',
] as const;

export const SavedItemCategorySchema = z.enum(SAVED_ITEM_CATEGORIES);

// ── Request DTOs ─────────────────────────────────────────────────────────────

// Links only ever point at http(s) resources (Google Maps, venue websites,
// hosted images) — restricting the scheme blocks `javascript:`/`data:` URLs
// from being stored and later rendered back to a user.
const HttpUrlSchema = z.url({ protocol: /^https?$/ });

export const CreateSavedItemSchema = z.object({
  name: z.string().min(1, 'Name is required').max(500),
  category: SavedItemCategorySchema,
  // Matches SavedItem.regionId @db.VarChar(50) in prisma/schema.prisma.
  region: z.string().min(1, 'Region is required').max(50),
  description: z.string().min(1, 'Description is required'),
  address: z.string().max(500).optional(),
  mapsUrl: HttpUrlSchema.max(1000).optional(),
  website: HttpUrlSchema.max(1000).optional(),
  imageUrl: HttpUrlSchema.max(1000).optional(),
});

export const ListSavedItemsQuerySchema = z.object({
  region: z.string().max(50).optional(),
  category: SavedItemCategorySchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const CheckSavedItemQuerySchema = z.object({
  name: z.string().min(1, 'Name is required'),
  region: z.string().min(1, 'Region is required').max(50),
  category: SavedItemCategorySchema,
});

// ── Response DTOs ─────────────────────────────────────────────────────────────

export const SavedItemResponseSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string(),
  category: SavedItemCategorySchema,
  region: z.string(),
  description: z.string(),
  address: z.string().nullable(),
  mapsUrl: z.string().nullable(),
  website: z.string().nullable(),
  imageUrl: z.string().nullable(),
  savedAt: ApiDateTimeSchema,
});

export const PaginatedSavedItemsResponseSchema = z.object({
  data: z.array(SavedItemResponseSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

export const CheckSavedItemResponseSchema = z.object({
  isSaved: z.boolean(),
  id: z.string().uuid().optional(),
});

// ── DTO classes ───────────────────────────────────────────────────────────────

export class CreateSavedItemDto extends createZodDto(CreateSavedItemSchema) {}
export class ListSavedItemsQueryDto extends createZodDto(ListSavedItemsQuerySchema) {}
export class CheckSavedItemQueryDto extends createZodDto(CheckSavedItemQuerySchema) {}
export class SavedItemResponseDto extends createZodDto(SavedItemResponseSchema) {}
export class PaginatedSavedItemsResponseDto extends createZodDto(
  PaginatedSavedItemsResponseSchema,
) {}
export class CheckSavedItemResponseDto extends createZodDto(CheckSavedItemResponseSchema) {}
