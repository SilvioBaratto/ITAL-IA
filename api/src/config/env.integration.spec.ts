/** Validates src/config/env.validation.ts wired through the real @nestjs/config module. */
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { validate } from './env.validation';

const ORIGINAL_ENV = process.env;

const REQUIRED_ENV: Record<string, string> = {
  DATABASE_URL:
    'postgresql://postgres.ref:pw@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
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

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, ...REQUIRED_ENV };
});

afterAll(() => {
  process.env = ORIGINAL_ENV;
});

describe('ConfigModule.forRoot with validate (required keys set)', () => {
  it('when DB_POOL_MAX is read, then it is a number carrying its default', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate })],
    }).compile();

    const config = moduleRef.get(ConfigService);

    expect(config.get('DB_POOL_MAX')).toBe(10);
    expect(config.getOrThrow('QDRANT_SEARCH_LIMIT')).toBe('5');
    expect(config.getOrThrow('QDRANT_SCORE_THRESHOLD')).toBe('0.30');
    expect(process.env.DB_POOL_MAX).toBe('10');

    await moduleRef.close();
  });

  it('when QDRANT_URL is missing, then compile rejects naming it', async () => {
    delete process.env.QDRANT_URL;

    await expect(
      Test.createTestingModule({
        imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate })],
      }).compile(),
    ).rejects.toThrow('Invalid environment variables: QDRANT_URL');
  });

  it('when PrismaModule is imported alongside ConfigModule, then PrismaService resolves', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate }),
        PrismaModule,
      ],
    }).compile();

    try {
      expect(moduleRef.get(PrismaService)).toBeDefined();
    } finally {
      await moduleRef.close();
    }
  });
});
