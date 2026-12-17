import {
  BadRequestException,
  StandardSchemaValidationPipe,
  type StandardSchemaValidationPipeOptions,
} from '@nestjs/common';

/** Message of every request-validation failure; the failing fields are listed separately. */
export const VALIDATION_FAILED_MESSAGE = 'Validation failed';

/**
 * Issues the native validation pipe reports. The type is read from the pipe's own options, so
 * this module does not depend directly on the Standard Schema package that defines it.
 */
export type SchemaIssues = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions['exceptionFactory']>
>[0];

/**
 * Joins a Standard Schema issue's `path` into a dotted string (e.g. `regionId`, relative to the
 * failing parameter's own schema). Per the spec, each segment is either a bare `PropertyKey` or a
 * `{ key }` wrapper; both forms are normalized to a plain string here.
 */
function formatIssuePath(path: SchemaIssues[number]['path']): string {
  if (!path) {
    return '';
  }
  return path
    .map((segment) =>
      String(typeof segment === 'object' && segment !== null ? segment.key : segment),
    )
    .join('.');
}

/**
 * Raised by the global `StandardSchemaValidationPipe` when a request parameter fails its schema.
 *
 * `BadRequestException`'s own `getResponse()` only ever returns what is passed to `super()`, so the
 * per-field detail has to travel there rather than live solely on `this.issues`: it is passed as an
 * `issues` field on the exception's response body (alongside the constant top-level `message`),
 * which `HttpExceptionFilter.catch()` reads back out and forwards to the client.
 */
export class SchemaValidationException extends BadRequestException {
  /**
   * @param issues - Every issue the schema reported, in the order it reported them.
   */
  constructor(readonly issues: SchemaIssues) {
    super({
      message: VALIDATION_FAILED_MESSAGE,
      issues: issues.map((issue) => ({
        path: formatIssuePath(issue.path),
        message: issue.message,
      })),
    });
  }
}

/**
 * Builds the validation pipe the application registers as `APP_PIPE`: Nest's
 * `StandardSchemaValidationPipe`, throwing {@link SchemaValidationException} so a failure keeps its
 * field detail. Used by the app's `APP_PIPE` registration in `app.module.ts` and exercised
 * directly by its own integration test, `schema-validation-pipeline.spec.ts`.
 *
 * @returns A new pipe; it validates only parameters that pass `{ schema }`.
 */
export function createSchemaValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) => new SchemaValidationException(issues),
  });
}
