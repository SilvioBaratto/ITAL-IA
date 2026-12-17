import { STATUS_CODES } from 'node:http';
import type { Request, Response } from 'express';

/** Message of every unexpected 500: the cause stays in the server log, never in the body. */
export const INTERNAL_ERROR_MESSAGE = 'Internal server error';

/**
 * Message of a 404 for a path no route serves. Nest's own text echoes the request URL including
 * its query string, which may carry credentials, so it is never sent.
 */
export const ROUTE_NOT_FOUND_MESSAGE = 'Route not found';

const UNKNOWN_STATUS_LABEL = 'Error';

/** One rejected field of a request, as reported to the client. */
export interface FieldIssue {
  /** Dot-separated location of the field in the payload. */
  path: string;
  message: string;
}

/** The single error shape every filter returns, so a client parses one format. */
export interface ErrorBody {
  statusCode: number;
  /** Standard reason phrase of `statusCode`. */
  error: string;
  message: string | readonly string[];
  /** Request path without the query string, which may carry credentials. */
  path: string;
  timestamp: string;
  /** Same value as the `X-Request-Id` response header; absent where the request logger does not run. */
  requestId?: string;
  /** Per-field detail of a validation failure. */
  issues?: readonly FieldIssue[];
}

/**
 * Reads the correlation id pino-http assigned to a request.
 *
 * @param request - The request being answered.
 * @returns The id, or `undefined` when the logger did not run for this route.
 */
export function requestIdOf(request: Request): string | undefined {
  // pino-http assigns the id in its middleware, which is mounted under the API prefix only.
  const { id } = request as { id?: unknown };
  return typeof id === 'string' ? id : undefined;
}

/**
 * Reads the full path of a request, without the query string, which may carry credentials.
 *
 * `request.path` alone is not enough: Nest answers an unknown path under the global prefix from a
 * router mounted at that prefix, and there Express reports the path relative to the mount, so the
 * mount point (`baseUrl`) is put back in front. Both come from Express's parse of the request
 * target, never from the raw target, which in absolute form (`GET http://user:pass@host/...`)
 * carries a scheme, a host and possibly credentials.
 *
 * @param request - The request being answered.
 * @returns The path, e.g. `/api/v1/items/42`.
 */
export function requestPathOf(request: Request): string {
  return `${request.baseUrl}${request.path}`;
}

/**
 * Describes a request for a log line: method, path without the query string, and correlation id.
 *
 * @param request - The request being answered.
 * @returns A single line free of headers, body and query, none of which are safe to log.
 */
export function describeRequest(request: Request): string {
  return `${request.method} ${requestPathOf(request)} (requestId: ${requestIdOf(request) ?? 'none'})`;
}

/**
 * Builds the error body for a response.
 *
 * @param input.status - HTTP status of the response.
 * @param input.message - Text safe to show a client; never the message of an unexpected error.
 * @param input.request - The failed request, for its path and correlation id.
 * @param input.issues - Per-field detail to include, for validation failures.
 * @returns The body, stamped with the current time.
 */
export function buildErrorBody(input: {
  status: number;
  message: string | readonly string[];
  request: Request;
  issues?: readonly FieldIssue[];
}): ErrorBody {
  const requestId = requestIdOf(input.request);
  return {
    statusCode: input.status,
    error: STATUS_CODES[input.status] ?? UNKNOWN_STATUS_LABEL,
    message: input.message,
    path: requestPathOf(input.request),
    timestamp: new Date().toISOString(),
    ...(requestId === undefined ? {} : { requestId }),
    ...(input.issues === undefined ? {} : { issues: input.issues }),
  };
}

/**
 * Writes an error body as the response.
 *
 * When the headers are already out, as happens when a stream fails midway, a status line cannot
 * be sent any more, so the connection is ended instead of throwing from inside the filter.
 *
 * @param response - The response to write to.
 * @param body - The body to send; its `statusCode` becomes the HTTP status.
 */
export function sendErrorBody(response: Response, body: ErrorBody): void {
  if (response.headersSent) {
    response.end();
    return;
  }
  response.status(body.statusCode).json(body);
}
