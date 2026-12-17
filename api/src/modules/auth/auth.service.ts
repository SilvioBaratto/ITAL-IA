import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { PrismaService } from '../../prisma/prisma.service';

// `createClient()`'s return type carries generic defaults that don't
// structurally match the bare `SupabaseClient` type re-exported by this
// package version; typing these fields from the factory itself keeps the
// assignment exact instead of relying on an `any`-widened generic slot.
type SupabaseAuthClient = ReturnType<typeof createClient>;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly supabase: SupabaseAuthClient;
  private readonly supabaseUrl: string;
  private adminClient: SupabaseAuthClient | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.supabaseUrl = this.configService.getOrThrow<string>('SUPABASE_URL');
    const supabaseKey = this.configService.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY');
    this.supabase = createClient(this.supabaseUrl, supabaseKey);
    this.logger.log('Supabase auth service initialized');
  }

  async getUser(jwt: string): Promise<{ id: string; email: string; role: string }> {
    const { data, error } = await this.supabase.auth.getUser(jwt);

    if (error || !data.user) {
      this.logger.warn(`Token validation failed: ${error?.message ?? 'No user returned'}`);
      throw new UnauthorizedException('Invalid or expired token');
    }

    return {
      id: data.user.id,
      email: data.user.email ?? '',
      role: data.user.role ?? 'authenticated',
    };
  }

  async deleteAccount(userId: string): Promise<void> {
    // Saved items go first because deleteMany is idempotent — a retry after a
    // transient DB failure here just matches zero rows. Deleting the Supabase
    // user last means the one irreversible step (it invalidates the user's
    // JWT and removes their only way to retry) only runs once nothing else
    // can fail, so a failed deletion never strands orphaned data with a user
    // who can no longer log back in to retry.
    try {
      await this.prisma.savedItem.deleteMany({ where: { userId } });
    } catch (error) {
      this.logger.error(
        `Failed to delete saved items for user ${userId} during account deletion: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );
      throw new Error('Failed to delete account');
    }

    const { error } = await this.getAdminClient().auth.admin.deleteUser(userId);
    if (error) {
      this.logger.error(`Failed to delete Supabase user ${userId}: ${error.message}`);
      throw new Error('Failed to delete account');
    }

    this.logger.log(`Account fully deleted for user ${userId}`);
  }

  private getAdminClient(): SupabaseAuthClient {
    if (!this.adminClient) {
      const serviceRoleKey = this.configService.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
      this.adminClient = createClient(this.supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
    }
    return this.adminClient;
  }
}
