/**
 * Validates src/app.setup.ts end to end through a probe application: the same `configureApp` /
 * `answerUnmatchedRequests` / `setupOpenApi` sequence `main.ts` runs, exercised with supertest so a
 * regression in registration order or wiring shows up the same way it would for a real client.
 */
import { Body, Controller, Get, INestApplication, Post, Req } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { Logger as PinoLogger, LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import {
  answerUnmatchedRequests,
  API_PREFIX,
  configureApp,
  isOpenApiEnabled,
  OPENAPI_PATH,
  setupOpenApi,
} from './app.setup';
import { createSchemaValidationPipe } from './common/pipes/schema-validation.pipe';
import { baseEnvSchema, createEnvValidator } from './config/env.base';
import { MAX_REQUEST_BODY_BYTES } from './config/http-limits';
import { buildLoggerParams, REQUEST_ID_HEADER } from './config/logger.config';

const PREFIXED = (path: string): string => `/${API_PREFIX}${path}`;
const TEST_DATABASE_URL = 'postgresql://localhost:5432/test';

const NamedBodySchema = z.object({ name: z.string().min(1) });

@Controller('probe')
class ProbeController {
  @Get('ok')
  ok(): { ok: boolean } {
    return { ok: true };
  }

  @Get('duplicate')
  duplicate(): never {
    throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['users_email_key'] },
    });
  }

  @Get('crash')
  crash(): never {
    throw new Error('boom');
  }

  @Post('named')
  named(@Body({ schema: NamedBodySchema }) body: z.infer<typeof NamedBodySchema>): {
    name: string;
  } {
    return { name: body.name };
  }

  @Get('client-ip')
  clientIp(@Req() req: Request): { ip: string | undefined } {
    return { ip: req.ip };
  }
}

interface ProbeAppOptions {
  env?: Record<string, string>;
  rateLimited?: boolean;
}

function configModuleFor(env: Record<string, string> = {}) {
  return ConfigModule.forRoot({
    isGlobal: true,
    ignoreEnvFile: true,
    // Ignores the function's own `config` argument on purpose: a real `.env` or the test runner's
    // own environment would otherwise leak into what each test validates.
    validate: () => createEnvValidator(baseEnvSchema)({ DATABASE_URL: TEST_DATABASE_URL, ...env }),
  });
}

/** Builds and starts a probe app through the exact sequence `main.ts` runs. */
async function startProbeApp(options: ProbeAppOptions = {}): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      configModuleFor(options.env),
      LoggerModule.forRoot(buildLoggerParams({ level: 'silent', pretty: false })),
      ...(options.rateLimited ? [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])] : []),
    ],
    controllers: [ProbeController],
    providers: [
      { provide: APP_PIPE, useFactory: createSchemaValidationPipe },
      ...(options.rateLimited ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }] : []),
    ],
  }).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  answerUnmatchedRequests(app);
  return app;
}

describe('routing', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp();
  });

  afterAll(() => app.close());

  it('serves a route registered under the prefix', async () => {
    const res = await request(app.getHttpServer()).get(PREFIXED('/probe/ok'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('answers the bare root with the shared JSON 404', async () => {
    const res = await request(app.getHttpServer()).get('/');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      message: 'Route not found',
      path: '/',
    });
  });

  it('answers the unprefixed /health the same way', async () => {
    const res = await request(app.getHttpServer()).get('/health');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      message: 'Route not found',
      path: '/health',
    });
  });
});

describe('security headers', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp();
  });

  afterAll(() => app.close());

  it('sets helmet defaults and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get(PREFIXED('/probe/ok'));

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp();
  });

  afterAll(() => app.close());

  it('grants a preflight from an allowed origin', async () => {
    const res = await request(app.getHttpServer())
      .options(PREFIXED('/probe/ok'))
      .set('Origin', 'http://localhost:4200')
      .set('Access-Control-Request-Method', 'GET');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:4200');
  });

  it('exposes the rate-limit and request-id headers to an allowed origin', async () => {
    const res = await request(app.getHttpServer())
      .get(PREFIXED('/probe/ok'))
      .set('Origin', 'http://localhost:4200');

    expect(res.headers['access-control-expose-headers']).toMatch(/x-request-id/i);
    expect(res.headers['access-control-expose-headers']).toContain('X-RateLimit-Remaining');
  });

  it('grants nothing to a foreign origin', async () => {
    const res = await request(app.getHttpServer())
      .get(PREFIXED('/probe/ok'))
      .set('Origin', 'http://evil.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('error filters', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp();
  });

  afterAll(() => app.close());

  it('answers a Prisma P2002 with 409, proving the Prisma filter runs before the catch-all', async () => {
    const res = await request(app.getHttpServer()).get(PREFIXED('/probe/duplicate'));

    expect(res.status).toBe(409);
  });

  it('answers an unexpected crash with the fixed 500 message', async () => {
    const res = await request(app.getHttpServer()).get(PREFIXED('/probe/crash'));

    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Internal server error');
  });

  it('answers an invalid body with 400 and per-field issues', async () => {
    const res = await request(app.getHttpServer())
      .post(PREFIXED('/probe/named'))
      .send({ name: '' });

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(res.body.issues.length).toBeGreaterThan(0);
  });

  it('answers an unknown route under the prefix with Route not found and no leaked query', async () => {
    const res = await request(app.getHttpServer()).get(PREFIXED('/probe/missing?token=secret'));

    expect(res.body.message).toBe('Route not found');
    expect(res.body.path).toBe(PREFIXED('/probe/missing'));
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});

describe('request bodies', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp();
  });

  afterAll(() => app.close());

  it('accepts a 150,000-character field, over Express default but under the raised limit', async () => {
    const res = await request(app.getHttpServer())
      .post(PREFIXED('/probe/named'))
      .send({ name: 'a'.repeat(150_000) });

    expect(res.status).toBe(201);
  });

  it('rejects a body over MAX_REQUEST_BODY_BYTES with 413, not 500', async () => {
    const res = await request(app.getHttpServer())
      .post(PREFIXED('/probe/named'))
      .send({ name: 'a'.repeat(MAX_REQUEST_BODY_BYTES) });

    expect(res.status).toBe(413);
    expect(res.body.error).toBe('Payload Too Large');
  });

  it("rejects malformed JSON with the fixed message, not the parser's own text", async () => {
    const res = await request(app.getHttpServer())
      .post(PREFIXED('/probe/named'))
      .set('Content-Type', 'application/json')
      .send('{"a":');

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Malformed JSON request body');
    expect(JSON.stringify(res.body)).not.toMatch(/token|position/i);
  });
});

describe('proxy trust', () => {
  it('reads the client address through the default one trusted hop', async () => {
    const app = await startProbeApp();

    const res = await request(app.getHttpServer())
      .get(PREFIXED('/probe/client-ip'))
      .set('X-Forwarded-For', '10.9.9.9, 203.0.113.7');

    expect(res.body.ip).toBe('203.0.113.7');
    await app.close();
  });

  it('ignores X-Forwarded-For when TRUST_PROXY_HOPS is 0', async () => {
    const app = await startProbeApp({ env: { TRUST_PROXY_HOPS: '0' } });

    const res = await request(app.getHttpServer())
      .get(PREFIXED('/probe/client-ip'))
      .set('X-Forwarded-For', '10.9.9.9, 203.0.113.7');

    expect(res.body.ip).not.toBe('203.0.113.7');
    await app.close();
  });
});

describe('request id', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp();
  });

  afterAll(() => app.close());

  it('echoes a valid inbound id in the header and in an error body', async () => {
    const res = await request(app.getHttpServer())
      .get(PREFIXED('/probe/missing'))
      .set(REQUEST_ID_HEADER, 'my-trace_01');

    expect(res.headers[REQUEST_ID_HEADER]).toBe('my-trace_01');
    expect(res.body.requestId).toBe('my-trace_01');
  });

  it('replaces an invalid inbound id, keeping the header and the body in agreement', async () => {
    const res = await request(app.getHttpServer())
      .get(PREFIXED('/probe/missing'))
      .set(REQUEST_ID_HEADER, 'bad id!');

    expect(res.headers[REQUEST_ID_HEADER]).not.toBe('bad id!');
    expect(res.body.requestId).toBe(res.headers[REQUEST_ID_HEADER]);
  });
});

describe('rate limiting behind a proxy', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startProbeApp({ rateLimited: true });
  });

  afterAll(() => app.close());

  it('throttles one forwarded client without affecting another', async () => {
    const throttledClient = '198.51.100.10';
    const otherClient = '198.51.100.20';
    const hit = (clientIp: string) =>
      request(app.getHttpServer()).get(PREFIXED('/probe/ok')).set('X-Forwarded-For', clientIp);

    await hit(throttledClient);
    await hit(throttledClient);
    const throttledResponse = await hit(throttledClient);
    expect(throttledResponse.status).toBe(429);

    const unaffectedResponse = await hit(otherClient);
    expect(unaffectedResponse.status).toBe(200);
  });
});

describe('wiring', () => {
  it('installs the pino logger and enables shutdown hooks, each exactly once', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        configModuleFor(),
        LoggerModule.forRoot(buildLoggerParams({ level: 'silent', pretty: false })),
      ],
      controllers: [ProbeController],
      providers: [{ provide: APP_PIPE, useFactory: createSchemaValidationPipe }],
    }).compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    const pinoLogger = app.get(PinoLogger);
    const useLoggerSpy = jest.spyOn(app, 'useLogger');
    const shutdownHooksSpy = jest.spyOn(app, 'enableShutdownHooks');

    configureApp(app);
    await app.init();

    expect(useLoggerSpy).toHaveBeenCalledTimes(1);
    expect(useLoggerSpy).toHaveBeenCalledWith(pinoLogger);
    expect(shutdownHooksSpy).toHaveBeenCalledTimes(1);

    await app.close();
  });
});

describe('isOpenApiEnabled', () => {
  it.each([
    ['production', undefined, false],
    ['production', true, true],
    ['development', undefined, true],
    ['development', false, false],
    [undefined, undefined, true],
  ] as const)(
    'when NODE_ENV is %s and API_DOCS_ENABLED is %s, then it returns %s',
    (nodeEnv, docsEnabled, expected) => {
      expect(isOpenApiEnabled({ NODE_ENV: nodeEnv, API_DOCS_ENABLED: docsEnabled })).toBe(expected);
    },
  );
});

describe('setupOpenApi', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        configModuleFor(),
        LoggerModule.forRoot(buildLoggerParams({ level: 'silent', pretty: false })),
      ],
      controllers: [ProbeController],
      providers: [{ provide: APP_PIPE, useFactory: createSchemaValidationPipe }],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    // setupOpenApi must run before answerUnmatchedRequests, or the catch-all would shadow it.
    setupOpenApi(app);
    answerUnmatchedRequests(app);
  });

  afterAll(() => app.close());

  it('publishes a document carrying a version and a bearer security scheme', async () => {
    const res = await request(app.getHttpServer()).get(`/${OPENAPI_PATH}-json`);

    expect(res.status).toBe(200);
    expect(res.body.info.version).toEqual(expect.any(String));
    expect(
      Object.keys(res.body.components.securitySchemes as Record<string, unknown>).length,
    ).toBeGreaterThan(0);
  });

  it('serves the UI as HTML', async () => {
    const res = await request(app.getHttpServer()).get(`/${OPENAPI_PATH}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
  });

  it('answers a path that merely resembles the docs path with the JSON 404', async () => {
    const res = await request(app.getHttpServer()).get(`/${OPENAPI_PATH}-missing`);

    expect(res.status).toBe(404);
    expect(res.body.path).toBe(`/${OPENAPI_PATH}-missing`);
  });
});
