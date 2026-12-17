import { z } from 'zod';

export const NearestComuneResponseSchema = z.object({
  name: z.string(),
  province: z.string(),
  regionId: z.string(),
  distance_km: z.number(),
});

export type NearestComuneResponseDto = z.infer<typeof NearestComuneResponseSchema>;
