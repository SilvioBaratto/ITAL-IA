import { HttpStatus, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import {
  buildErrorBody,
  ROUTE_NOT_FOUND_MESSAGE,
  sendErrorBody,
} from './common/filters/error-body';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { rejectMalformedJson } from './common/filters/malformed-json.middleware';
import { PrismaClientExceptionFilter } from './common/filters/prisma-exception.filter';
import { PRODUCTION_NODE_ENV, type BaseEnv } from './config/env.base';
import { MAX_REQUEST_BODY_BYTES } from './config/http-limits';
import { REQUEST_ID_HEADER } from './config/logger.config';

/** Path prefix of every route, which is also the API version a client pins to. */
export const API_PREFIX = 'api/v1';

/** Where the OpenAPI UI is served; it sits outside {@link API_PREFIX}. */
export const OPENAPI_PATH = 'docs';

// npm sets npm_package_version only for a process started through an npm script; Vercel and the
// container start node directly, so they report the fallback.
const APP_VERSION: string = process.env.npm_package_version ?? '1.0.0';

// Local dev ports for the two frontends (ITAL-IA at 4200, a second app at
// 4300) when CORS_ORIGINS isn't set; production always sets CORS_ORIGINS.
const DEFAULT_CORS_ORIGINS = ['http://localhost:4200', 'http://localhost:4300'];
const CORS_PREFLIGHT_MAX_AGE_SECONDS = 3600;

/** Relaxes CSP just enough for the Swagger UI's own assets to render. */
function configureSecurity(app: INestApplication): void {
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https://cdn.jsdelivr.net'],
        },
      },
    }),
  );
}

function configureCors(app: INestApplication): void {
  const corsOrigins =
    process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()) ?? DEFAULT_CORS_ORIGINS;
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'Origin',
      'User-Agent',
      'X-Requested-With',
      'X-Client-Info',
      REQUEST_ID_HEADER,
    ],
    // @nestjs/throttler's ThrottlerGuard sends `X-RateLimit-*` (no hyphen
    // after "X"); exposing the hyphenated variant meant the frontend could
    // never actually read the real header. The request id is exposed so a
    // browser client can quote it when reporting a failed call.
    exposedHeaders: ['X-RateLimit-Remaining', REQUEST_ID_HEADER],
    maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
  });
}

/**
 * Applies everything about the HTTP surface that must be identical in production and in tests:
 * logger, shutdown hooks, proxy trust, security headers, CORS, the JSON body limit, the `api/v1`
 * prefix and the error filters.
 *
 * Call it before `init()` or `listen()`: the body parser registered here replaces Nest's default
 * only when it is in place before initialisation. The application must run on the Express
 * platform and import `ConfigModule` (for `TRUST_PROXY_HOPS`) and `LoggerModule`.
 *
 * @param app - The application to configure.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService, ConfigService<BaseEnv, true>>(ConfigService);
  const expressApp = app as NestExpressApplication;
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  // Vercel's edge and the compose nginx each sit one hop in front of the API; without trusting
  // them the rate limiter keys every caller on the proxy's address and all users share one limit.
  expressApp.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  configureSecurity(app);
  configureCors(app);
  // After CORS, so a 413 from the parser still carries the CORS headers and the browser can read
  // it instead of reporting an opaque network error.
  expressApp.useBodyParser('json', { limit: MAX_REQUEST_BODY_BYTES });
  app.use(rejectMalformedJson);
  app.setGlobalPrefix(API_PREFIX);
  // Nest tries global filters from the last registered to the first, so the catch-all goes in
  // first: the Prisma filter, registered after it, then gets to look at its own errors before the
  // catch-all turns them into a 500.
  app.useGlobalFilters(new HttpExceptionFilter(), new PrismaClientExceptionFilter());
}

/**
 * Answers every request that nothing else handled with the shared 404 error body.
 *
 * NestJS 12 answers an unknown path itself only under the global prefix; anywhere else Express
 * would send its own HTML page, which echoes the path. Call this after `init()`, so the handler is
 * the last one Express tries: every route, the OpenAPI UI and Nest's own not-found and error
 * handlers come first.
 *
 * @param app - An initialised application on the Express platform.
 */
export function answerUnmatchedRequests(app: INestApplication): void {
  app.use((request: Request, response: Response) => {
    sendErrorBody(
      response,
      buildErrorBody({ status: HttpStatus.NOT_FOUND, message: ROUTE_NOT_FOUND_MESSAGE, request }),
    );
  });
}

/**
 * Decides whether the OpenAPI UI is published.
 *
 * @param env.API_DOCS_ENABLED - Explicit choice; wins over the environment default.
 * @param env.NODE_ENV - Runtime mode. Without an explicit choice the UI is published everywhere
 *   except production, where it would hand anyone a map of every route.
 * @returns `true` when {@link setupOpenApi} should run.
 */
export function isOpenApiEnabled(env: Pick<BaseEnv, 'API_DOCS_ENABLED' | 'NODE_ENV'>): boolean {
  return env.API_DOCS_ENABLED ?? env.NODE_ENV !== PRODUCTION_NODE_ENV;
}

/**
 * Publishes the OpenAPI document and its UI at OPENAPI_PATH, outside the API prefix. Call it
 * before answerUnmatchedRequests, which would otherwise answer the UI paths with a 404.
 *
 * @param app - The configured application.
 */
export function setupOpenApi(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('ITAL-IA API')
    .setDescription('Italy regional discovery API')
    .setVersion(APP_VERSION)
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(OPENAPI_PATH, app, document);
}
