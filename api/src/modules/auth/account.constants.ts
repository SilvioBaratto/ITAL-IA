/** Client-facing text of the 500 answered when any account-deletion step fails. */
export const ACCOUNT_DELETION_FAILED_MESSAGE = 'Failed to delete account';

/** Body text of a successful `DELETE /auth/account`. */
export const ACCOUNT_DELETED_MESSAGE = 'Account eliminato con successo.';

/** Names under which account deletion is written to the audit trail. */
export const ACCOUNT_AUDIT_ACTIONS = {
  purgeSavedItems: 'account.purge-saved-items',
  delete: 'account.delete',
} as const;
