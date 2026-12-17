/** Validates src/prisma/prisma.service.ts. */
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { SUPABASE_ROOT_CA_PEM } from '../common/certs/supabase-root-ca';
import type { BaseEnv } from '../config/env.base';
import { buildPoolConfig, logIdlePoolConnectionError, PrismaService } from './prisma.service';

jest.mock('@prisma/adapter-pg', () => {
  const actual = jest.requireActual<typeof import('@prisma/adapter-pg')>('@prisma/adapter-pg');
  return {
    ...actual,
    PrismaPg: jest.fn(
      (...args: ConstructorParameters<typeof actual.PrismaPg>) => new actual.PrismaPg(...args),
    ),
  };
});

const PINNED = { rejectUnauthorized: true, ca: SUPABASE_ROOT_CA_PEM };
const POOLER_URL =
  'postgresql://postgres.ref:pw@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true';
const CONNECT_TIMEOUT_MS = 2_500;
const QUERY_TIMEOUT_MS = 7_500;
const POOL_MAX = 4;

beforeEach(() => {
  jest.mocked(PrismaPg).mockClear();
});

describe('buildPoolConfig', () => {
  it('when given a plain pooler URL, then it returns the pinned connection, size and timeouts', () => {
    const poolConfig = buildPoolConfig({
      DATABASE_URL: POOLER_URL,
      DB_CONNECT_TIMEOUT_MS: CONNECT_TIMEOUT_MS,
      DB_QUERY_TIMEOUT_MS: QUERY_TIMEOUT_MS,
      DB_POOL_MAX: POOL_MAX,
    });

    expect(poolConfig).toEqual({
      connectionString: POOLER_URL,
      ssl: PINNED,
      max: POOL_MAX,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
    });
  });

  it('when a timeout is configured, then it carries no statement_timeout property', () => {
    const poolConfig = buildPoolConfig({
      DATABASE_URL: POOLER_URL,
      DB_CONNECT_TIMEOUT_MS: CONNECT_TIMEOUT_MS,
      DB_QUERY_TIMEOUT_MS: QUERY_TIMEOUT_MS,
      DB_POOL_MAX: POOL_MAX,
    });

    expect(poolConfig).not.toHaveProperty('statement_timeout');
  });

  it.each([
    ['pgbouncer=true'],
    ['sslmode=require'],
    ['sslmode=verify-full'],
    ['sslmode=disable'],
    ['sslmode=require&uselibpqcompat=true'],
    ['ssl=0'],
    ['ssl=true'],
    ['ssl=no-verify'],
    ['sslnegotiation=direct'],
  ])(
    'when the URL carries %s, then a client built from the pool config still uses the pinned CA',
    (query) => {
      const poolConfig = buildPoolConfig({
        DATABASE_URL: `${POOLER_URL}&${query}`,
        DB_CONNECT_TIMEOUT_MS: CONNECT_TIMEOUT_MS,
        DB_QUERY_TIMEOUT_MS: QUERY_TIMEOUT_MS,
        DB_POOL_MAX: POOL_MAX,
      });

      const client = new Client(poolConfig) as unknown as {
        connectionParameters: { ssl: unknown };
      };

      expect(client.connectionParameters.ssl).toEqual(PINNED);
    },
  );
});

describe('logIdlePoolConnectionError', () => {
  let warnLog: jest.SpyInstance;

  beforeEach(() => {
    warnLog = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('when the error has a code, then one warning carries the code and not the message', () => {
    const reset = Object.assign(new Error('read ECONNRESET from 10.0.0.5:5432'), {
      code: 'ECONNRESET',
    });

    logIdlePoolConnectionError(reset);

    expect(warnLog).toHaveBeenCalledTimes(1);
    expect(warnLog).toHaveBeenCalledWith(expect.stringContaining('ECONNRESET'));
    expect(warnLog).not.toHaveBeenCalledWith(expect.stringContaining('10.0.0.5'));
  });

  it('when the error has no code, then its name is logged instead', () => {
    logIdlePoolConnectionError(new TypeError('x'));

    expect(warnLog).toHaveBeenCalledWith(expect.stringContaining('TypeError'));
  });
});

describe('PrismaService', () => {
  const config = new ConfigService<BaseEnv, true>({
    DATABASE_URL: `${POOLER_URL}&sslmode=require`,
    DB_CONNECT_TIMEOUT_MS: CONNECT_TIMEOUT_MS,
    DB_QUERY_TIMEOUT_MS: QUERY_TIMEOUT_MS,
    DB_POOL_MAX: POOL_MAX,
  });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('when constructed, then PrismaPg is called with the pinned pool config and the error hook', () => {
    new PrismaService(config);

    expect(jest.mocked(PrismaPg)).toHaveBeenCalledWith(
      {
        connectionString: POOLER_URL,
        ssl: PINNED,
        max: POOL_MAX,
        connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
        query_timeout: QUERY_TIMEOUT_MS,
      },
      { onPoolError: logIdlePoolConnectionError },
    );
  });

  it('when the module initialises, then the client connects', async () => {
    const service = new PrismaService(config);
    const connect = jest.spyOn(service, '$connect').mockResolvedValue();

    await service.onModuleInit();

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('when the module is destroyed, then the client disconnects', async () => {
    const service = new PrismaService(config);
    const disconnect = jest.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('when a connection fails at start-up, then the error reaches the caller', async () => {
    const service = new PrismaService(config);
    jest.spyOn(service, '$connect').mockRejectedValue(new Error('connect ECONNREFUSED'));

    await expect(service.onModuleInit()).rejects.toThrow('connect ECONNREFUSED');
  });

  describe('isHealthy', () => {
    it('returns true and logs nothing when the query succeeds', async () => {
      const service = new PrismaService(config);
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      jest.spyOn(service, '$queryRaw' as never).mockResolvedValue([{ '?column?': 1 }] as never);

      await expect(service.isHealthy()).resolves.toBe(true);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('returns false and logs the underlying error when the query fails', async () => {
      const service = new PrismaService(config);
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const dbError = new Error('connection refused');
      jest.spyOn(service, '$queryRaw' as never).mockRejectedValue(dbError as never);

      await expect(service.isHealthy()).resolves.toBe(false);

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('connection refused'),
        dbError.stack,
      );
    });
  });
});
