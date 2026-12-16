import { ChatOpenAI } from '@langchain/openai';

/**
 * Inputs for building the shared ChatOpenAI client. Every call site — the
 * runtime chat path via LlmModule and offline ingestion scripts — constructs
 * one of these with its own retry/timeout budget and passes it to
 * createChatModel.
 */
export interface ChatModelOptions {
  apiKey: string;
  model: string;
  baseURL?: string;
  maxRetries: number;
  timeoutMs: number;
}

/**
 * Builds the ChatOpenAI client used for every OpenAI chat completion in this
 * codebase.
 *
 * `useResponsesApi` and `zdrEnabled` are hardcoded, not threaded through
 * ChatModelOptions: the Responses API and zero-data-retention are Global
 * Constraints of the migration design (confirmed against the live API in the
 * Task 1 spike), not per-call-site choices.
 */
export function createChatModel(options: ChatModelOptions): ChatOpenAI {
  return new ChatOpenAI({
    apiKey: options.apiKey,
    model: options.model,
    maxRetries: options.maxRetries,
    timeout: options.timeoutMs,
    useResponsesApi: true,
    zdrEnabled: true,
    configuration: options.baseURL
      ? { baseURL: options.baseURL }
      : undefined,
  });
}
