import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import helmet from 'helmet';
import type { Express } from 'express';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';
import { PrismaClientExceptionFilter } from '../common/filters/prisma-exception.filter';
import { AppLoggerService } from '../common/logger/app-logger.service';

// Inlined at build time via the npm_package_version env var that Node sets
// automatically, with a fallback so serverless cold starts without the env
// var still produce a sensible value.
const APP_VERSION: string = process.env.npm_package_version ?? '1.0.0';

// Local dev ports for the two frontends (ITAL-IA at 4200, a second app at
// 4300) when CORS_ORIGINS isn't set; production always sets CORS_ORIGINS.
const DEFAULT_CORS_ORIGINS = ['http://localhost:4200', 'http://localhost:4300'];
const CORS_PREFLIGHT_MAX_AGE_SECONDS = 3600;

/** Per-entry-point values that {@link configureApp} can't infer on its own. */
export interface ConfigureAppOptions {
  /**
   * Reported by the root `/` route only (`/health` is a bare liveness check
   * with no body fields). Callers pass their own entry-point-specific
   * default (`main.ts` uses "development" for local dev, `serverless.ts`
   * uses "production" for the Vercel build).
   */
  environment: string;
}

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
    ],
    // @nestjs/throttler's ThrottlerGuard sends `X-RateLimit-*` (no hyphen
    // after "X"); exposing the hyphenated variant meant the frontend could
    // never actually read the real header.
    exposedHeaders: ['X-RateLimit-Remaining'],
    maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
  });
}

/**
 * ZodValidationPipe and ZodSerializerInterceptor are registered globally in
 * AppModule (not here) so they also apply inside module-level tests.
 */
function configureGlobalFilters(app: INestApplication): void {
  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(
    new HttpExceptionFilter(),
    new PrismaClientExceptionFilter(httpAdapter),
  );
}

function configureSwaggerDocs(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('ITAL-IA API')
    .setDescription('Italy regional discovery API')
    .setVersion(APP_VERSION)
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, cleanupOpenApiDoc(document));
}

/** The two Express routes that intentionally sit outside the `/api/v1` prefix. */
function registerUtilityRoutes(app: INestApplication, options: ConfigureAppOptions): void {
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.get('/', (_req, res) => {
    res.json({
      message: 'Welcome to the ITAL-IA API!',
      version: APP_VERSION,
      status: 'operational',
      environment: options.environment,
      api_version: 'v1',
      docs_url: '/docs',
    });
  });
  // Liveness only: confirms the process is up and answering HTTP, with no
  // dependency checks. A platform's basic uptime probe hits this one;
  // `/api/v1/health` (health.controller.ts) does the real readiness check.
  expressApp.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
}

/**
 * Wires the request pipeline and bootstrap concerns shared by every entry
 * point: security headers, CORS, the global `/api/v1` prefix, exception
 * filters, Swagger docs, and the unauthenticated root + health routes.
 *
 * Deliberately excludes anything that differs per entry point — how the
 * Nest app itself is created (HTTP adapter, logger levels) and how it's
 * started (`app.listen` vs `app.init`) stay in each entry point's own
 * bootstrap function.
 */
export function configureApp(app: INestApplication, options: ConfigureAppOptions): void {
  app.enableShutdownHooks();

  // Requires `bufferLogs: true` on NestFactory.create (set by every entry
  // point) so bootstrap-time logs aren't dropped before this call replaces
  // Nest's default logger.
  app.useLogger(new AppLoggerService());

  configureSecurity(app);
  configureCors(app);
  app.setGlobalPrefix('api/v1', { exclude: ['docs', 'docs/(.*)'] });
  configureGlobalFilters(app);
  configureSwaggerDocs(app);
  registerUtilityRoutes(app, options);
}
