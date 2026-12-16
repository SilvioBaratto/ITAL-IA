import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import type { QdrantClient } from '@qdrant/js-client-rest';
import { QdrantService } from './qdrant.service';

/** Reaches the private `QdrantClient` field to stub its network calls directly. */
function getClientStub(service: QdrantService): Pick<QdrantClient, 'search' | 'getCollection'> {
  return (service as unknown as { client: Pick<QdrantClient, 'search' | 'getCollection'> }).client;
}

describe('QdrantService', () => {
  let service: QdrantService;
  let mockSearch: jest.Mock;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        QdrantService,
        {
          provide: ConfigService,
          useValue: {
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
            // OPENAI_BASE_URL is optional — the service falls back to the
            // public API when it's absent.
            get: jest.fn(() => undefined),
          },
        },
      ],
    }).compile();

    service = module.get(QdrantService);

    // Mock embed to avoid real OpenAI calls
    jest.spyOn(service, 'embed').mockResolvedValue(new Array(3072).fill(0));

    // Mock the internal Qdrant client search
    mockSearch = jest.fn().mockResolvedValue([
      {
        score: 0.9,
        payload: {
          chunk_id: '1',
          text: 'Test text',
          page_title: 'Test',
          page_summary: '',
          category: 'culture',
          region: 'Friuli Venezia Giulia',
          source_url: 'https://example.com',
          source_file: 'test.md',
          section_title: 'Test Section',
          links: [],
          addresses: [],
          image_urls: [],
          opening_hours: null,
          prices: null,
          chunk_index: 0,
          total_chunks_in_page: 1,
        },
      },
    ]);
    getClientStub(service).search = mockSearch;
  });

  it('should search without filter when no region is provided', async () => {
    await service.search('test query', 5);

    expect(mockSearch).toHaveBeenCalledWith(
      'italia-kb',
      expect.objectContaining({
        limit: 5,
        score_threshold: 0.75,
        with_payload: true,
        filter: undefined,
      }),
    );
  });

  it('should search with region filter when region is provided', async () => {
    await service.search('test query', 5, 'Friuli Venezia Giulia');

    expect(mockSearch).toHaveBeenCalledWith(
      'italia-kb',
      expect.objectContaining({
        limit: 5,
        score_threshold: 0.75,
        with_payload: true,
        filter: {
          must: [{ key: 'region', match: { value: 'Friuli Venezia Giulia' } }],
        },
      }),
    );
  });

  it('should return mapped results with score and payload', async () => {
    const results = await service.search('test query', 5, 'Friuli Venezia Giulia');

    expect(results).toHaveLength(1);
    expect(results[0].score).toBe(0.9);
    expect(results[0].payload.region).toBe('Friuli Venezia Giulia');
    expect(results[0].payload.text).toBe('Test text');
  });

  describe('isHealthy', () => {
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
      errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      errorSpy.mockRestore();
    });

    it('returns true and logs nothing when the collection is reachable', async () => {
      getClientStub(service).getCollection = jest.fn().mockResolvedValue({ points_count: 10 });

      await expect(service.isHealthy()).resolves.toBe(true);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('returns false and logs the underlying error when the collection check fails', async () => {
      const qdrantError = new Error('ECONNREFUSED');
      getClientStub(service).getCollection = jest.fn().mockRejectedValue(qdrantError);

      await expect(service.isHealthy()).resolves.toBe(false);

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('ECONNREFUSED'),
        qdrantError.stack,
      );
    });
  });
});
