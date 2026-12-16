import { ChatOpenAI } from '@langchain/openai';
import { createChatModel } from '../../src/modules/llm/chat-model.factory';

const DEFAULT_CHAT_MODEL = 'gpt-5.2';

/**
 * Ingestion scripts run once over a whole KB and can tolerate a slower,
 * more persistent retry/timeout budget than the request-serving runtime
 * path (LlmModule's RUNTIME_CHAT_* constants) — a long script stall is
 * fine where a live chat request would not be.
 */
const INGESTION_CHAT_MAX_RETRIES = 3;
const INGESTION_CHAT_TIMEOUT_MS = 60_000;

/**
 * Builds the ChatOpenAI client shared by this repo's offline ingestion
 * scripts (chunk-kb.ts, extract-pois.ts). Throws if OPENAI_API_KEY is
 * unset, instead of silently building a client that would only fail once
 * the first file in the batch loop reaches it.
 */
export function createIngestionChatModel(): ChatOpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is required to run this ingestion script.');
  }
  return createChatModel({
    apiKey,
    model: process.env.OPENAI_CHAT_MODEL ?? DEFAULT_CHAT_MODEL,
    baseURL: process.env.OPENAI_BASE_URL,
    maxRetries: INGESTION_CHAT_MAX_RETRIES,
    timeoutMs: INGESTION_CHAT_TIMEOUT_MS,
  });
}
