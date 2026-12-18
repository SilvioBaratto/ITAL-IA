/**
 * Validates the auth wiring end to end through a probe application built the same way
 * `src/app.setup.spec.ts` builds one for the rest of the HTTP surface: `configureApp`, `app.init()`,
 * then `answerUnmatchedRequests`. Exercises `AccessTokenGuard`, `AuthService`, `CurrentUserController`
 * and `AccountController` together, with Supabase and Prisma replaced by test doubles.
 */
import { Writable } from 'node:stream';
import {
  Controller,
  Get,
  Global,
  INestApplication,
  Module,
  StandardSchemaSerializerInterceptor,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AuthApiError, type UserResponse } from '@supabase/supabase-js';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import { answerUnmatchedRequests, API_PREFIX, configureApp } from '../../app.setup';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { Public } from '../../common/decorators/public.decorator';
import { createSchemaValidationPipe } from '../../common/pipes/schema-validation.pipe';
import { validate } from '../../config/env.validation';
import { buildLoggerParams } from '../../config/logger.config';
import { PrismaService } from '../../prisma/prisma.service';
import { ACCOUNT_DELETED_MESSAGE, ACCOUNT_DELETION_FAILED_MESSAGE } from './account.constants';
import { AuthModule } from './auth.module';
import { SUPABASE_ADMIN_CLIENT, type SupabaseAdminClient } from './supabase-admin-client.provider';
import { SUPABASE_CLIENT } from './supabase-client.provider';

const PREFIXED = (path: string): string => `/${API_PREFIX}${path}`;

const REQUIRED_ENV: Record<string, string> = {
  DATABASE_URL: 'postgresql://postgres:pw@localhost:5432/postgres',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'publishable-key',
  OPENAI_API_KEY: 'openai-key',
  OPENAI_EMBEDDINGS_MODEL: 'text-embedding-3-large',
  OPENAI_EMBEDDINGS_DIM: '3072',
  QDRANT_URL: 'https://cluster.qdrant.io',
  QDRANT_API_KEY: 'qdrant-key',
  QDRANT_COLLECTION_NAME: 'italia-kb',
  QDRANT_SCORE_THRESHOLD: '0.30',
  QDRANT_SEARCH_LIMIT: '5',
};

@Controller('probe')
class ProbeController {
  @Public()
  @Get('open')
  open(): { ok: boolean } {
    return { ok: true };
  }
}

/** Collects what pino writes, parsed line by line. */
class CapturedLines extends Writable {
  readonly lines: Record<string, unknown>[] = [];

  override _write(chunk: Buffer, _encoding: string, done: () => void): void {
    this.lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
    done();
  }
}

/** Doubles PrismaModule: a real module would need a live database the probe app never touches. */
function prismaStubModule(deleteMany: jest.Mock): new () => unknown {
  @Global()
  @Module({
    providers: [{ provide: PrismaService, useValue: { savedItem: { deleteMany } } }],
    exports: [PrismaService],
  })
  class PrismaStubModule {}
  return PrismaStubModule;
}

interface ProbeApp {
  app: INestApplication;
  sink: CapturedLines;
  getUser: jest.Mock<Promise<UserResponse>, [string?]>;
  deleteMany: jest.Mock;
}

async function buildProbeApp(adminClient: SupabaseAdminClient | null): Promise<ProbeApp> {
  const sink = new CapturedLines();
  const getUser = jest.fn<Promise<UserResponse>, [string?]>();
  const deleteMany = jest.fn().mockResolvedValue({ count: 0 });

  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: () => validate(REQUIRED_ENV),
      }),
      LoggerModule.forRoot(
        buildLoggerParams({ level: 'silent', pretty: false, destination: sink }),
      ),
      prismaStubModule(deleteMany),
      AuthModule,
    ],
    controllers: [ProbeController],
    providers: [
      { provide: APP_GUARD, useClass: AccessTokenGuard },
      { provide: APP_PIPE, useFactory: createSchemaValidationPipe },
      { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
    ],
  })
    .overrideProvider(SUPABASE_CLIENT)
    .useValue({ auth: { getUser } })
    .overrideProvider(SUPABASE_ADMIN_CLIENT)
    .useValue(adminClient)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  answerUnmatchedRequests(app);
  return { app, sink, getUser, deleteMany };
}

function resolvedUser(overrides: Record<string, unknown> = {}): UserResponse {
  return {
    data: {
      user: {
        id: 'user-1',
        aud: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        created_at: '2026-01-01T00:00:00Z',
        email: 'ada@example.com',
        role: 'authenticated',
        ...overrides,
      },
    },
    error: null,
  } as unknown as UserResponse;
}

describe('auth HTTP wiring (admin client configured)', () => {
  let probe: ProbeApp;

  beforeAll(async () => {
    probe = await buildProbeApp({
      auth: { admin: { deleteUser: jest.fn().mockResolvedValue({ error: null }) } },
    });
  });

  afterAll(() => probe.app.close());

  beforeEach(() => {
    probe.getUser.mockReset();
    probe.sink.lines.length = 0;
  });

  describe('GET /auth/me without a usable token', () => {
    it('answers 401 and never calls the verifier when there is no Authorization header', async () => {
      const res = await request(probe.app.getHttpServer()).get(PREFIXED('/auth/me'));

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication required');
      expect(probe.getUser).not.toHaveBeenCalled();
    });

    it('answers 401 the same way for a non-bearer scheme', async () => {
      const res = await request(probe.app.getHttpServer())
        .get(PREFIXED('/auth/me'))
        .set('Authorization', 'Basic abc');

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication required');
      expect(probe.getUser).not.toHaveBeenCalled();
    });
  });

  describe('GET /auth/me with a token Supabase rejects', () => {
    it('answers 401 with the generic credentials message', async () => {
      probe.getUser.mockResolvedValue({
        data: { user: null },
        error: new AuthApiError('invalid JWT', 403, 'bad_jwt'),
      });

      const res = await request(probe.app.getHttpServer())
        .get(PREFIXED('/auth/me'))
        .set('Authorization', 'Bearer not-a-jwt');

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid or expired credentials');
    });
  });

  describe('GET /auth/me when Supabase cannot be reached', () => {
    it('answers 503 and still carries a request id header', async () => {
      probe.getUser.mockRejectedValue(new Error('network down'));

      const res = await request(probe.app.getHttpServer())
        .get(PREFIXED('/auth/me'))
        .set('Authorization', 'Bearer some-token');

      expect(res.status).toBe(503);
      expect(res.body.message).toBe('Authentication service temporarily unavailable');
      expect(res.headers['x-request-id']).toEqual(expect.any(String));
    });
  });

  describe('GET /auth/me with a verified user', () => {
    it('maps a missing email to null and never leaks an unlisted field', async () => {
      probe.getUser.mockResolvedValue(resolvedUser({ id: 'user-no-email', email: '' }));

      const res = await request(probe.app.getHttpServer())
        .get(PREFIXED('/auth/me'))
        .set('Authorization', 'Bearer some-token');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: 'user-no-email', email: null, roles: ['authenticated'] });
      expect(res.body).not.toHaveProperty('aud');
    });

    it('returns a real email unchanged', async () => {
      probe.getUser.mockResolvedValue(
        resolvedUser({ id: 'user-with-email', email: 'ada@example.com' }),
      );

      const res = await request(probe.app.getHttpServer())
        .get(PREFIXED('/auth/me'))
        .set('Authorization', 'Bearer some-token');

      expect(res.status).toBe(200);
      expect(res.body.email).toBe('ada@example.com');
    });
  });

  describe('a public route', () => {
    it('answers 200 with no Authorization header', async () => {
      const res = await request(probe.app.getHttpServer()).get(PREFIXED('/probe/open'));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });
  });

  describe('DELETE /auth/account', () => {
    it('deletes saved items, answers the success body and writes one account.delete audit line', async () => {
      const userId = 'delete-user-1';
      probe.getUser.mockResolvedValue(resolvedUser({ id: userId }));

      const res = await request(probe.app.getHttpServer())
        .delete(PREFIXED('/auth/account'))
        .set('Authorization', 'Bearer some-token');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: ACCOUNT_DELETED_MESSAGE });
      expect(probe.deleteMany).toHaveBeenCalledWith({ where: { userId } });

      const deleteLines = probe.sink.lines.filter(
        (line) => line.event === 'audit.action' && line.action === 'account.delete',
      );
      expect(deleteLines).toHaveLength(1);
      expect(deleteLines[0]).toMatchObject({ actorId: userId, resourceId: userId });
    });
  });
});

describe('auth HTTP wiring (no admin client configured)', () => {
  let probe: ProbeApp;

  beforeAll(async () => {
    probe = await buildProbeApp(null);
  });

  afterAll(() => probe.app.close());

  it('refuses DELETE /auth/account with 500 and never touches saved items', async () => {
    probe.getUser.mockResolvedValue(resolvedUser({ id: 'delete-user-2' }));

    const res = await request(probe.app.getHttpServer())
      .delete(PREFIXED('/auth/account'))
      .set('Authorization', 'Bearer some-token');

    expect(res.status).toBe(500);
    expect(res.body.message).toBe(ACCOUNT_DELETION_FAILED_MESSAGE);
    expect(probe.deleteMany).not.toHaveBeenCalled();
  });
});
