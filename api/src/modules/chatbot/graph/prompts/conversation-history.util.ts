import type { BaseMessageLike } from '@langchain/core/messages';

/**
 * Prefix the frontend always applies when flattening one conversation turn
 * into the plain strings `ChatRequestSchema`'s `conversation_history.messages`
 * accepts (see `frontend/src/app/pages/chatbot/chatbot.ts`'s
 * `` `${m.role}: ${m.content}` `` mapping). The DTO itself only guarantees a
 * plain string — this convention isn't enforced by a schema — so it is
 * treated as a hint, not a certainty, by {@link buildHistoryMessages}.
 */
const HISTORY_ENTRY_PATTERN = /^(user|assistant): ([\s\S]*)$/;

/** Marks a history entry that didn't match the expected "role: content" convention. */
const UNRECOGNIZED_HISTORY_PREFIX = '[Cronologia, turno non riconosciuto]';

/**
 * Turns client-supplied conversation history into its own role-tagged chat
 * messages instead of a block of text spliced into the system prompt.
 *
 * This is the fix for treating history as higher-trust system content: a
 * crafted turn (e.g. one engineered to look like an instruction) now only
 * ever arrives as an ordinary user/assistant message, the same trust level
 * a model gives the live question, never as something that could be
 * mistaken for a system-level directive.
 *
 * @param entries - Raw history strings, each expected to start with
 *   `"user: "` or `"assistant: "` per the frontend's convention, oldest
 *   first.
 * @returns One chat message per entry, in the same order. An entry
 *   matching the convention becomes a `human`/`ai` message holding only its
 *   content (the role prefix stripped); an entry that doesn't match — the
 *   DTO doesn't guarantee the shape — is still carried as its own `human`
 *   message, labelled as unrecognized history, rather than guessed at or
 *   silently dropped.
 */
export function buildHistoryMessages(entries: string[]): BaseMessageLike[] {
  return entries.map((entry): BaseMessageLike => {
    const match = HISTORY_ENTRY_PATTERN.exec(entry);
    if (!match) {
      return ['human', `${UNRECOGNIZED_HISTORY_PREFIX} ${entry}`];
    }
    const [, role, content] = match;
    return [role === 'assistant' ? 'ai' : 'human', content];
  });
}
