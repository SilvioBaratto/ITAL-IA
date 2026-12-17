import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';
    let issues: Array<{ path: string; message: string }> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as { message?: unknown; error?: unknown; issues?: unknown };
        message = this.extractMessage(resp, exception);
        error = typeof resp.error === 'string' ? resp.error : 'Error';
        issues = this.extractIssues(resp);
      }
    }
    // Non-HttpException (TypeError, Prisma/SDK internals, etc.): keep the
    // generic client-facing message above — exception.message can contain
    // internals (DB column names, file paths, SDK error bodies) that must
    // not reach the client.

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const detail = exception instanceof Error ? exception.message : String(exception);
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`Unhandled ${status} exception on ${request.path}: ${detail}`, stack);
    }

    response.status(status).json({
      statusCode: status,
      error,
      message,
      ...(issues ? { issues } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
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
  private extractIssues(resp: {
    issues?: unknown;
  }): Array<{ path: string; message: string }> | undefined {
    if (
      Array.isArray(resp.issues) &&
      resp.issues.every(
        (issue): issue is { path: string; message: string } =>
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
