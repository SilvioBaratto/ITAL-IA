/** Names under which saved-item changes are written to the audit trail. */
export const SAVED_ITEM_AUDIT_ACTIONS = {
  upsert: 'saved-item.upsert',
  delete: 'saved-item.delete',
} as const;
