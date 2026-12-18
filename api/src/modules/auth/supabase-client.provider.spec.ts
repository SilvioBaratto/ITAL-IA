import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../config/env.validation';
import {
  createTimeoutFetch,
  SUPABASE_CLIENT,
  SUPABASE_SERVER_AUTH_OPTIONS,
  supabaseClientProvider,
} from './supabase-client.provider';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

const TEST_SUPABASE_URL = 'https://project.supabase.co';
const TEST_SUPABASE_PUBLISHABLE_KEY = 'publishable-key';

// A stub keeps these values out of process.env, which `ConfigService` reads first.
const configService = {
  get: (key: string) =>
    ({
      SUPABASE_URL: TEST_SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: TEST_SUPABASE_PUBLISHABLE_KEY,
    })[key],
} as unknown as ConfigService<Env, true>;

/** Validates src/modules/auth/supabase-client.provider.ts supabaseClientProvider. */
describe('supabaseClientProvider', () => {
  it('when the provider is declared, then it registers SUPABASE_CLIENT and injects the config', () => {
    expect(supabaseClientProvider.provide).toBe(SUPABASE_CLIENT);
    expect(supabaseClientProvider.inject).toEqual([ConfigService]);
  });

  it('when the factory runs, then the client is created from the configured URL and key', async () => {
    const client = { auth: {} } as unknown as SupabaseClient;
    (createClient as unknown as jest.Mock).mockReturnValue(client);

    const created = await supabaseClientProvider.useFactory(configService);

    expect(created).toBe(client);
    expect(createClient).toHaveBeenCalledWith(TEST_SUPABASE_URL, TEST_SUPABASE_PUBLISHABLE_KEY, {
      auth: SUPABASE_SERVER_AUTH_OPTIONS,
      global: { fetch: expect.any(Function) as unknown },
    });
  });
});

/** Validates src/modules/auth/supabase-client.provider.ts createTimeoutFetch. */
describe('createTimeoutFetch', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('when the request outlives timeoutMs, then the signal passed to fetch is aborted', async () => {
    let capturedSignal: AbortSignal | undefined;
    global.fetch = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });

    void createTimeoutFetch(10)('https://example.com');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(capturedSignal?.aborted).toBe(true);
  });

  it('when the caller supplies its own signal, then aborting it still aborts the signal passed to fetch', () => {
    let capturedSignal: AbortSignal | undefined;
    global.fetch = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const controller = new AbortController();

    void createTimeoutFetch(60_000)('https://example.com', { signal: controller.signal });
    controller.abort();

    expect(capturedSignal?.aborted).toBe(true);
  });

  it('when called, then input and the other init fields reach fetch unchanged', async () => {
    const mockFetch = jest.fn().mockResolvedValue(undefined);
    global.fetch = mockFetch;

    await createTimeoutFetch(60_000)('https://example.com/path', {
      method: 'POST',
      headers: { 'x-test': '1' },
    });

    expect(mockFetch).toHaveBeenCalledWith('https://example.com/path', {
      method: 'POST',
      headers: { 'x-test': '1' },
      signal: expect.any(AbortSignal) as unknown,
    });
  });
});
