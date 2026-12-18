import { z } from 'zod';

export const ComuneResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  province: z.string(),
  regionId: z.string(),
  latitude: z.any(),
  longitude: z.any(),
});

export const PaginatedComuneResponseSchema = z.object({
  data: z.array(ComuneResponseSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

export type ComuneResponseDto = z.infer<typeof ComuneResponseSchema>;
export type PaginatedComuneResponseDto = z.infer<typeof PaginatedComuneResponseSchema>;
