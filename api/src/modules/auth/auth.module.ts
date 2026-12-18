import { Module } from '@nestjs/common';
import { ACCESS_TOKEN_VERIFIER } from '../../common/auth/access-token-verifier';
import { CurrentUserController } from '../../common/auth/current-user.controller';
import { AuditModule } from '../../common/audit/audit.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { AuthService } from './auth.service';
import { supabaseAdminClientProvider } from './supabase-admin-client.provider';
import { supabaseClientProvider } from './supabase-client.provider';

/**
 * Wires Supabase token verification and account deletion into the application.
 *
 * Exports only the verifier port, which the global `AccessTokenGuard` resolves; the concrete
 * services and both Supabase clients stay private to the module.
 */
@Module({
  imports: [AuditModule],
  controllers: [CurrentUserController, AccountController],
  providers: [
    supabaseClientProvider,
    supabaseAdminClientProvider,
    AuthService,
    AccountService,
    { provide: ACCESS_TOKEN_VERIFIER, useExisting: AuthService },
  ],
  exports: [ACCESS_TOKEN_VERIFIER],
})
export class AuthModule {}
