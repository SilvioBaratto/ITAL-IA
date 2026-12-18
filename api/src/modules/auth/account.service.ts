import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuditLogger } from '../../common/audit/audit-logger';
import {
  SAVED_ITEMS_REPOSITORY,
  type SavedItemsRepository,
} from '../saved-items/saved-items.repository';
import { ACCOUNT_AUDIT_ACTIONS, ACCOUNT_DELETION_FAILED_MESSAGE } from './account.constants';
import { SUPABASE_ADMIN_CLIENT, type SupabaseAdminClient } from './supabase-admin-client.provider';

/**
 * Deletes a user's account and everything the API stores for it.
 *
 * The steps run in a fixed order for reasons that do not generalise, so they cannot be reordered
 * without re-reasoning about each one: the service-role client is checked first, because without it
 * nothing downstream can succeed, and failing before touching data beats discovering the gap after
 * saved items are already gone. Saved items are purged next, before the Supabase account, because
 * `deleteMany` is idempotent — a retry after a failure here just matches fewer rows. The Supabase
 * account is deleted last because that step is the one no retry can repeat: it invalidates the
 * caller's token, so a failure after it would strand a user who still has data but can no longer
 * authenticate to delete it. Deleting it last means a failure always leaves the account intact and
 * retryable, never orphaned data behind a user who can't sign back in.
 *
 * One edge case does not fit this ordering and is accepted rather than engineered around: if the
 * 5-second Supabase timeout fires after Supabase has already deleted the user server-side, this
 * method still reports failure. The caller's next request then gets 401 and lands on the login
 * page, which is the correct end state even though the local error was a false negative.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @Inject(SAVED_ITEMS_REPOSITORY) private readonly savedItems: SavedItemsRepository,
    @Inject(SUPABASE_ADMIN_CLIENT) private readonly adminClient: SupabaseAdminClient | null,
    private readonly audit: AuditLogger,
  ) {}

  /**
   * Deletes the saved items and the Supabase account belonging to `userId`, in that order, and
   * records both steps to the audit trail once each has succeeded.
   *
   * @param userId - Subject id of the account to delete.
   * @throws Error carrying {@link ACCOUNT_DELETION_FAILED_MESSAGE} when the service-role client is
   *   unavailable or any deletion step fails; the underlying cause is attached and logged.
   */
  async deleteAccount(userId: string): Promise<void> {
    const admin = this.requireAdminClient();
    await this.purgeSavedItems(userId);
    this.audit.record(ACCOUNT_AUDIT_ACTIONS.purgeSavedItems, userId, userId);
    await this.deleteSupabaseUser(admin, userId);
    this.audit.record(ACCOUNT_AUDIT_ACTIONS.delete, userId, userId);
  }

  private requireAdminClient(): SupabaseAdminClient {
    if (this.adminClient === null) {
      this.logger.error('Account deletion refused: SUPABASE_SERVICE_ROLE_KEY is not configured');
      throw new Error(ACCOUNT_DELETION_FAILED_MESSAGE);
    }
    return this.adminClient;
  }

  private async purgeSavedItems(userId: string): Promise<void> {
    try {
      await this.savedItems.deleteAllForUser(userId);
    } catch (error) {
      this.logger.error(
        { err: error },
        `Failed to delete saved items for user ${userId} during account deletion`,
      );
      throw new Error(ACCOUNT_DELETION_FAILED_MESSAGE, { cause: error });
    }
  }

  private async deleteSupabaseUser(admin: SupabaseAdminClient, userId: string): Promise<void> {
    try {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) {
        throw error;
      }
    } catch (error) {
      this.logger.error({ err: error }, `Failed to delete Supabase user ${userId}`);
      throw new Error(ACCOUNT_DELETION_FAILED_MESSAGE, { cause: error });
    }
  }
}
