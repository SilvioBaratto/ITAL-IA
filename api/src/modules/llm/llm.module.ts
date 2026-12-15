import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createChatModel } from './chat-model.factory';
import { CHAT_MODEL } from './llm.tokens';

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
          model: config.get<string>('OPENAI_CHAT_MODEL') ?? 'gpt-5.2',
          baseURL: config.get<string>('OPENAI_BASE_URL'),
          maxRetries: 1,
          timeoutMs: 30_000,
        }),
    },
  ],
  exports: [CHAT_MODEL],
})
export class LlmModule {}
