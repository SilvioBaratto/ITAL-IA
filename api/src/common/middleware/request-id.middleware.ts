import { randomUUID } from 'node:crypto';
import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { requestContextStorage } from '../logger/request-context';

const REQUEST_ID_HEADER = 'X-Request-Id';

// Accepts a UUID or a short opaque token (e.g. a proxy-generated trace id);
// rejects anything else so a client can't stuff arbitrary, unbounded, or
// log-injection-prone text into every log line of its own request.
const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Establishes the correlation id for this request and makes it available to
 * every log line emitted while handling it.
 *
 * Reuses an inbound `X-Request-Id` when the client or an upstream proxy
 * already set one and it looks like a real id (so a trace survives a hop
 * between services), otherwise mints a fresh one. Must run before any other
 * middleware in the chain: the id is only visible to code that executes
 * inside the `AsyncLocalStorage.run()` callback below, which wraps the rest
 * of the request's handling (middleware, guards, interceptors, the route
 * handler).
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const inboundHeader = req.headers[REQUEST_ID_HEADER.toLowerCase()];
    const inboundId = Array.isArray(inboundHeader) ? inboundHeader[0] : inboundHeader;
    const requestId =
      inboundId && VALID_REQUEST_ID.test(inboundId) ? inboundId : randomUUID();

    res.setHeader(REQUEST_ID_HEADER, requestId);
    requestContextStorage.run({ requestId }, next);
  }
}
