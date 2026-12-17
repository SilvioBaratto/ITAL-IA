import { inspect } from 'node:util';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  buildErrorBody,
  describeRequest,
  type FieldIssue,
  INTERNAL_ERROR_MESSAGE,
  ROUTE_NOT_FOUND_MESSAGE,
  sendErrorBody,
} from './error-body';

interface ResolvedError {
  status: number;
  message: string | readonly string[];
  issues?: readonly FieldIssue[];
}

// Plain `number`, not `HttpStatus`: `status` above is already a bare number (from
// `exception.getStatus()`), and comparing it against the enum member directly trips
// @typescript-eslint/no-unsafe-enum-comparison.
const FIRST_SERVER_ERROR_STATUS: number = HttpStatus.INTERNAL_SERVER_ERROR;

/** Nest's router answers an unknown path under the prefix with `Cannot <method> <url>`, query string included. */
function isRouterNotFound(exception: HttpException, request: Request): boolean {
  return (
    exception instanceof NotFoundException &&
    exception.message === `Cannot ${request.method} ${request.originalUrl}`
  );
}

/**
 * Last line of defence: turns anything thrown while handling a request into the shared error body.
 *
 * A thrown `HttpException` keeps its status and message, because the code that threw it chose both
 * for the client; the router's own 404 is replaced, since its text echoes the query string.
 * Anything else is an unexpected failure, so the client gets a fixed message and the cause goes to
 * the log only.
 *
 * Every 5xx is logged once: an unexpected error at `error` with the error itself, a 5xx
 * `HttpException` at `warn` unless it carries a cause.
 *
 * Nest tries global filters from the last registered to the first. Register this catch-all first,
 * so that the more specific filters registered after it get the first chance.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const { status, message, issues } = this.resolve(exception, request);
    if (status >= FIRST_SERVER_ERROR_STATUS) {
      this.logServerError(exception, request, status);
    }
    sendErrorBody(
      http.getResponse<Response>(),
      buildErrorBody({ status, message, request, issues }),
    );
  }

  private resolve(exception: unknown, request: Request): ResolvedError {
    if (!(exception instanceof HttpException)) {
      // Its message can carry internals (DB column names, file paths, SDK error bodies).
      return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: INTERNAL_ERROR_MESSAGE };
    }
    const status = exception.getStatus();
    if (isRouterNotFound(exception, request)) {
      return { status, message: ROUTE_NOT_FOUND_MESSAGE };
    }
    const body = exception.getResponse();
    if (typeof body === 'string') {
      return { status, message: body };
    }
    const fields = body as { message?: unknown; issues?: unknown };
    return {
      status,
      message: this.extractMessage(fields, exception),
      issues: this.extractIssues(fields),
    };
  }

  private logServerError(exception: unknown, request: Request, status: number): void {
    const summary = `${describeRequest(request)} failed with ${status}`;
    if (exception instanceof HttpException) {
      if (exception.cause === undefined) {
        this.logger.warn(summary);
        return;
      }
      this.logger.error({ err: exception.cause }, summary);
      return;
    }
    // `{ err }` rather than a stack string: nestjs-pino keeps a second argument only when it looks
    // like a stack, so anything else would vanish from the log.
    this.logger.error(
      { err: exception instanceof Error ? exception : inspect(exception) },
      summary,
    );
  }

  /**
   * Resolves the client-facing message for an `HttpException` whose response body is an object.
   * Nest's own exceptions (and the `StandardSchemaValidationPipe`) only ever put a string or a
   * string[] in `message`; anything else is untrusted shape from a thrown value and falls back to
   * the exception's own `.message`.
   */
  private extractMessage(resp: { message?: unknown }, exception: HttpException): string | string[] {
    if (typeof resp.message === 'string') {
      return resp.message;
    }
    if (Array.isArray(resp.message) && resp.message.every((m) => typeof m === 'string')) {
      return resp.message;
    }
    return exception.message;
  }

  /**
   * Reads the per-field validation detail off an `HttpException` response body, if present. Only
   * `SchemaValidationException`'s response carries this field; its shape is validated defensively
   * like `extractMessage` above, since it still comes from a thrown value's own body. Returns
   * `undefined` (never throws) when the field is absent or malformed.
   */
  private extractIssues(resp: { issues?: unknown }): FieldIssue[] | undefined {
    if (
      Array.isArray(resp.issues) &&
      resp.issues.every(
        (issue): issue is FieldIssue =>
          typeof issue === 'object' &&
          issue !== null &&
          typeof (issue as { path?: unknown }).path === 'string' &&
          typeof (issue as { message?: unknown }).message === 'string',
      )
    ) {
      return resp.issues;
    }
    return undefined;
  }
}
