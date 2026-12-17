import { z } from 'zod';

/**
 * Validates a real `Date` (what Prisma returns for a `DateTime` column) and
 * serializes it as an ISO 8601 string in the response.
 *
 * Plain `z.date()` can't be converted to JSON Schema (zod throws "Date
 * cannot be represented in JSON Schema"), which crashes Swagger doc
 * generation at startup for any response DTO that uses it. Piping through
 * `z.iso.datetime()` gives the OpenAPI document a real `string`/`date-time`
 * schema instead.
 */
export const ApiDateTimeSchema = z
  .date()
  .transform((date) => date.toISOString())
  .pipe(z.iso.datetime());
