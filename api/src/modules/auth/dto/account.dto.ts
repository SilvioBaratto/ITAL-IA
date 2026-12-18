import { z } from 'zod';

/** Response contract of `DELETE /auth/account`. */
export const DeleteAccountResponseSchema = z.object({
  message: z.string(),
});

/** Response body of `DELETE /auth/account`, derived from {@link DeleteAccountResponseSchema}. */
export type DeleteAccountResponseDto = z.infer<typeof DeleteAccountResponseSchema>;
