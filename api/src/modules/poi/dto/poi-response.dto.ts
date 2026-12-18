import { z } from 'zod';
import { PoiCategory, RegionGroup } from '../../../../generated/prisma/client';
import { ApiDateTimeSchema } from '../../../common/schemas/api-date-time.schema';

// ── Shared ──────────────────────────────────────────────────────────────────

const RegionSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  group: z.nativeEnum(RegionGroup),
});

const ComuneSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  province: z.string(),
  regionId: z.string().optional(),
  region: RegionSummarySchema.optional(),
});

// ── Response schemas ──────────────────────────────────────────────────────────

export const PoiResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  comuneId: z.string().uuid(),
  category: z.nativeEnum(PoiCategory),
  address: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  mapsUrl: z.string().nullable(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
  createdAt: ApiDateTimeSchema,
  updatedAt: ApiDateTimeSchema,
  comune: ComuneSummarySchema.optional(),
});

export const PaginatedPoiResponseSchema = z.object({
  data: z.array(PoiResponseSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

export const PoiStatItemSchema = z.object({
  category: z.nativeEnum(PoiCategory),
  count: z.number().int().nonnegative(),
});

export const RelatedPoiItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  category: z.nativeEnum(PoiCategory),
  imageUrl: z.string().nullable(),
  address: z.string().nullable(),
  // PoiService.findRelated always selects the comune alongside the POI so the
  // related-POIs card can show "{venue} — {comune}"; omitting it here would
  // let response serialization silently strip a field the service returns.
  comune: ComuneSummarySchema,
});

// ── DTO types ─────────────────────────────────────────────────────────────

export type PoiResponseDto = z.infer<typeof PoiResponseSchema>;
export type PaginatedPoiResponseDto = z.infer<typeof PaginatedPoiResponseSchema>;
export type PoiStatItemDto = z.infer<typeof PoiStatItemSchema>;
export type RelatedPoiItemDto = z.infer<typeof RelatedPoiItemSchema>;
