import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createChatModel } from './chat-model.factory';
import { CHAT_MODEL } from './llm.tokens';

const DEFAULT_CHAT_MODEL = 'gpt-5.2';
const RUNTIME_CHAT_MAX_RETRIES = 1;
const RUNTIME_CHAT_TIMEOUT_MS = 30_000;

/**
 * Provides the shared ChatOpenAI client used by runtime chat consumers
 * (behind the CHAT_MODEL token). Ingestion scripts build their own
 * ChatOpenAI via createChatModel directly, with a larger retry/timeout
 * budget than the one pinned here for request-serving code.
 */
@Module({
  providers: [
    {
      provide: CHAT_MODEL,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createChatModel({
          apiKey: config.getOrThrow<string>('OPENAI_API_KEY'),
          model: config.get<string>('OPENAI_CHAT_MODEL') ?? DEFAULT_CHAT_MODEL,
          baseURL: config.get<string>('OPENAI_BASE_URL'),
          maxRetries: RUNTIME_CHAT_MAX_RETRIES,
          timeoutMs: RUNTIME_CHAT_TIMEOUT_MS,
        }),
    },
  ],
  exports: [CHAT_MODEL],
})
export class LlmModule {}
