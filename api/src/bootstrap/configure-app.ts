import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import helmet from 'helmet';
import type { Express } from 'express';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';
import { PrismaClientExceptionFilter } from '../common/filters/prisma-exception.filter';

// Inlined at build time via the npm_package_version env var that Node sets
// automatically, with a fallback so serverless cold starts without the env
// var still produce a sensible value.
const APP_VERSION: string = process.env.npm_package_version ?? '1.0.0';

/** Per-entry-point values that {@link configureApp} can't infer on its own. */
export interface ConfigureAppOptions {
  /**
   * Reported by the root `/` and `/health` routes. Callers pass their own
   * entry-point-specific default (`main.ts` uses "development" for local
   * dev, `serverless.ts` uses "production" for the Vercel build).
   */
  environment: string;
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

  // Relax CSP for Swagger UI assets.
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

  const corsOrigins = process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()) ?? [
    'http://localhost:4200',
    'http://localhost:4300',
  ];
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
    maxAge: 3600,
  });

  app.setGlobalPrefix('api/v1', {
    exclude: ['docs', 'docs/(.*)'],
  });

  // ZodValidationPipe and ZodSerializerInterceptor are registered globally
  // in AppModule so they apply inside module-level tests too.
  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(
    new HttpExceptionFilter(),
    new PrismaClientExceptionFilter(httpAdapter),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('ITAL-IA API')
    .setDescription('Italy regional discovery API')
    .setVersion(APP_VERSION)
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, cleanupOpenApiDoc(document));

  // Outside the `/api/v1` prefix: a human-friendly root and an
  // uptime-monitor-friendly health check.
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
  expressApp.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
}
