import { z } from 'zod';

export const RegionResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  group: z.enum(['NORD', 'CENTRO', 'SUD', 'ISOLE']),
  hasKB: z.boolean(),
});

export type RegionResponseDto = z.infer<typeof RegionResponseSchema>;
