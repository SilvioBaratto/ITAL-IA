import { Logger } from '@nestjs/common';
import { AuditLogger } from '../../common/audit/audit-logger';
import type { SavedItemsRepository } from '../saved-items/saved-items.repository';
import { ACCOUNT_AUDIT_ACTIONS, ACCOUNT_DELETION_FAILED_MESSAGE } from './account.constants';
import { AccountService } from './account.service';
import type { SupabaseAdminClient } from './supabase-admin-client.provider';

const USER_ID = 'user-1';

function buildService(options: {
  adminClient: SupabaseAdminClient | null;
  deleteAllForUser?: jest.Mock;
  deleteUser?: jest.Mock;
}): { service: AccountService; audit: { record: jest.Mock } } {
  const savedItems = {
    deleteAllForUser: options.deleteAllForUser ?? jest.fn().mockResolvedValue(0),
  } as unknown as SavedItemsRepository;
  const audit = { record: jest.fn() };
  const service = new AccountService(
    savedItems,
    options.adminClient,
    audit as unknown as AuditLogger,
  );
  return { service, audit };
}

function adminClientWith(deleteUser: jest.Mock): SupabaseAdminClient {
  return { auth: { admin: { deleteUser } } };
}

describe('AccountService.deleteAccount', () => {
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('when every step succeeds, then saved items are deleted before the Supabase user and both actions are recorded in order', async () => {
    const deleteAllForUser = jest.fn().mockResolvedValue(2);
    const deleteUser = jest.fn().mockResolvedValue({ error: null });
    const { service, audit } = buildService({
      adminClient: adminClientWith(deleteUser),
      deleteAllForUser,
      deleteUser,
    });
    const order: string[] = [];
    deleteAllForUser.mockImplementation(async () => {
      order.push('purge');
      return 2;
    });
    deleteUser.mockImplementation(async () => {
      order.push('delete-user');
      return { error: null };
    });

    await service.deleteAccount(USER_ID);

    expect(order).toEqual(['purge', 'delete-user']);
    expect(deleteAllForUser).toHaveBeenCalledWith(USER_ID);
    expect(deleteUser).toHaveBeenCalledWith(USER_ID);
    expect(audit.record.mock.calls).toEqual([
      [ACCOUNT_AUDIT_ACTIONS.purgeSavedItems, USER_ID, USER_ID],
      [ACCOUNT_AUDIT_ACTIONS.delete, USER_ID, USER_ID],
    ]);
  });

  it('when the admin client is null, then the deletion is refused before touching any data', async () => {
    const { service, audit } = buildService({ adminClient: null });

    await expect(service.deleteAccount(USER_ID)).rejects.toThrow(ACCOUNT_DELETION_FAILED_MESSAGE);

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0][0]).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('when purging saved items rejects, then the Supabase user is never deleted and the cause is preserved', async () => {
    const cause = new Error('database unavailable');
    const deleteAllForUser = jest.fn().mockRejectedValue(cause);
    const deleteUser = jest.fn();
    const { service, audit } = buildService({
      adminClient: adminClientWith(deleteUser),
      deleteAllForUser,
      deleteUser,
    });

    const outcome = service.deleteAccount(USER_ID).catch((error: unknown) => error);
    const error = (await outcome) as Error;

    expect(error.message).toBe(ACCOUNT_DELETION_FAILED_MESSAGE);
    expect(error.cause).toBe(cause);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0][1]).toContain(USER_ID);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('when Supabase answers deleteUser with an error, then the purge was recorded but the account deletion was not', async () => {
    const deleteAllForUser = jest.fn().mockResolvedValue(1);
    const supabaseError = new Error('not found');
    const deleteUser = jest.fn().mockResolvedValue({ error: supabaseError });
    const { service, audit } = buildService({
      adminClient: adminClientWith(deleteUser),
      deleteAllForUser,
      deleteUser,
    });

    await expect(service.deleteAccount(USER_ID)).rejects.toThrow(ACCOUNT_DELETION_FAILED_MESSAGE);

    expect(audit.record.mock.calls).toEqual([
      [ACCOUNT_AUDIT_ACTIONS.purgeSavedItems, USER_ID, USER_ID],
    ]);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it('when deleteUser throws, then the same failure and audit behaviour apply as for a returned error', async () => {
    const deleteAllForUser = jest.fn().mockResolvedValue(1);
    const thrown = new Error('network failure');
    const deleteUser = jest.fn().mockRejectedValue(thrown);
    const { service, audit } = buildService({
      adminClient: adminClientWith(deleteUser),
      deleteAllForUser,
      deleteUser,
    });

    const error = (await service
      .deleteAccount(USER_ID)
      .catch((caught: unknown) => caught)) as Error;

    expect(error.message).toBe(ACCOUNT_DELETION_FAILED_MESSAGE);
    expect(error.cause).toBe(thrown);
    expect(audit.record.mock.calls).toEqual([
      [ACCOUNT_AUDIT_ACTIONS.purgeSavedItems, USER_ID, USER_ID],
    ]);
  });
});
