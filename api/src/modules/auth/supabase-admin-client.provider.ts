import { Logger, type FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../config/env.validation';
import {
  createTimeoutFetch,
  SUPABASE_AUTH_TIMEOUT_MS,
  SUPABASE_SERVER_AUTH_OPTIONS,
} from './supabase-client.provider';

/** Injection token for the service-role Supabase client that deletes accounts, or `null`. */
export const SUPABASE_ADMIN_CLIENT = Symbol('SUPABASE_ADMIN_CLIENT');

/**
 * The part of the service-role client that account deletion uses. Narrowed because the full client
 * bypasses Row Level Security, so nothing beyond `deleteUser` should be reachable from a service.
 */
export interface SupabaseAdminClient {
  readonly auth: { readonly admin: Pick<SupabaseClient['auth']['admin'], 'deleteUser'> };
}

const logger = new Logger('SupabaseAdminClient');

/**
 * Builds the service-role client once at start-up, or `null` when `SUPABASE_SERVICE_ROLE_KEY` is
 * unset. The key stays optional so the API boots without it; a `null` client makes account deletion
 * refuse before it deletes anything, instead of discovering the gap half-way through. Calls are
 * bounded by the same timeout as token checks.
 */
export const supabaseAdminClientProvider: FactoryProvider<SupabaseAdminClient | null> = {
  provide: SUPABASE_ADMIN_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) => {
    const serviceRoleKey = config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true });
    if (serviceRoleKey === undefined) {
      logger.warn(
        'SUPABASE_SERVICE_ROLE_KEY is not set: DELETE /auth/account will refuse every request',
      );
      return null;
    }
    return createClient(config.get('SUPABASE_URL', { infer: true }), serviceRoleKey, {
      auth: SUPABASE_SERVER_AUTH_OPTIONS,
      global: { fetch: createTimeoutFetch(SUPABASE_AUTH_TIMEOUT_MS) },
    });
  },
};
