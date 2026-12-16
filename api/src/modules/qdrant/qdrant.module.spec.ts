import { Inject, Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { EmbeddingsClientService } from './embeddings-client.service';
import type { IQdrantService } from './qdrant.interface';
import { QdrantService } from './qdrant.service';
import { QDRANT_SERVICE } from './qdrant.tokens';

/** Minimal stand-in for a real consumer, injecting only through the token/interface. */
@Injectable()
class FakeQdrantConsumer {
  constructor(@Inject(QDRANT_SERVICE) public readonly qdrant: IQdrantService) {}
}

const fakeConfigService = {
  getOrThrow: jest.fn((key: string) => {
    const env: Record<string, string> = {
      QDRANT_URL: 'http://localhost:6333',
      QDRANT_API_KEY: 'test-key',
      QDRANT_COLLECTION_NAME: 'italia-kb',
      QDRANT_SCORE_THRESHOLD: '0.75',
      QDRANT_SEARCH_LIMIT: '5',
      OPENAI_EMBEDDINGS_MODEL: 'text-embedding-3-large',
      OPENAI_API_KEY: 'test-openai-key',
      OPENAI_EMBEDDINGS_DIM: '3072',
    };
    return env[key];
  }),
  get: jest.fn(() => undefined),
};

describe('QdrantModule DI wiring', () => {
  it('resolves QDRANT_SERVICE to the same instance as the concrete QdrantService', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        { provide: ConfigService, useValue: fakeConfigService },
        EmbeddingsClientService,
        QdrantService,
        { provide: QDRANT_SERVICE, useExisting: QdrantService },
      ],
    }).compile();

    expect(moduleRef.get(QDRANT_SERVICE)).toBe(moduleRef.get(QdrantService));
  });

  it('lets a consumer injecting only via the token be given a fake implementation', async () => {
    const fakeQdrant: IQdrantService = {
      search: jest.fn().mockResolvedValue([]),
      embed: jest.fn().mockResolvedValue([]),
      isHealthy: jest.fn().mockResolvedValue(true),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FakeQdrantConsumer,
        { provide: QDRANT_SERVICE, useValue: fakeQdrant },
      ],
    }).compile();

    const consumer = moduleRef.get(FakeQdrantConsumer);

    expect(consumer.qdrant).toBe(fakeQdrant);
    await expect(consumer.qdrant.isHealthy()).resolves.toBe(true);
  });
});
