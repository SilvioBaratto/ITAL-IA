import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../config/env.validation';
import {
  SUPABASE_ADMIN_CLIENT,
  supabaseAdminClientProvider,
} from './supabase-admin-client.provider';
import { SUPABASE_SERVER_AUTH_OPTIONS } from './supabase-client.provider';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

const TEST_SUPABASE_URL = 'https://project.supabase.co';
const TEST_SERVICE_ROLE_KEY = 'service-role-key';

function configServiceWith(serviceRoleKey: string | undefined): ConfigService<Env, true> {
  return {
    get: (key: string) =>
      (
        ({
          SUPABASE_URL: TEST_SUPABASE_URL,
          SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
        }) as Record<string, string | undefined>
      )[key],
  } as unknown as ConfigService<Env, true>;
}

type LoggerSpy = jest.SpyInstance<void, [message: unknown, ...optionalParams: unknown[]]>;

/** Validates src/modules/auth/supabase-admin-client.provider.ts supabaseAdminClientProvider. */
describe('supabaseAdminClientProvider', () => {
  let warn: LoggerSpy;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    (createClient as unknown as jest.Mock).mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('when the provider is declared, then it registers SUPABASE_ADMIN_CLIENT and injects the config', () => {
    expect(supabaseAdminClientProvider.provide).toBe(SUPABASE_ADMIN_CLIENT);
    expect(supabaseAdminClientProvider.inject).toEqual([ConfigService]);
  });

  it('when the service role key is unset, then the factory returns null and logs one warning', () => {
    const created = supabaseAdminClientProvider.useFactory(configServiceWith(undefined));

    expect(created).toBeNull();
    expect(createClient).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  it('when the service role key is set, then the factory builds a client with it', () => {
    const client = { auth: { admin: {} } } as unknown as SupabaseClient;
    (createClient as unknown as jest.Mock).mockReturnValue(client);

    const created = supabaseAdminClientProvider.useFactory(
      configServiceWith(TEST_SERVICE_ROLE_KEY),
    );

    expect(created).toBe(client);
    expect(createClient).toHaveBeenCalledWith(TEST_SUPABASE_URL, TEST_SERVICE_ROLE_KEY, {
      auth: SUPABASE_SERVER_AUTH_OPTIONS,
      global: { fetch: expect.any(Function) as unknown },
    });
    expect(warn).not.toHaveBeenCalled();
  });
});
