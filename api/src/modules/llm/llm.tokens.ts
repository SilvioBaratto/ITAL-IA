/**
 * DI token for the shared ChatOpenAI instance provided by LlmModule.
 * Inject with `@Inject(CHAT_MODEL)` since ChatOpenAI isn't itself a Nest class.
 */
export const CHAT_MODEL = Symbol('CHAT_MODEL');
