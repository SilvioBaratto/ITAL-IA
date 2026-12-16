import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import {
  QdrantClient,
  QdrantClientTimeoutError,
  QdrantClientUnexpectedResponseError,
} from '@qdrant/js-client-rest';
import { QDRANT_REQUEST_TIMEOUT_MS, QdrantService } from './qdrant.service';
import { EmbeddingsClientService } from './embeddings-client.service';
import type { ItaliaKBPayload } from './schemas/italia-kb-payload.schema';

/** Reaches the private `QdrantClient` field to stub its network calls directly. */
function getClientStub(service: QdrantService): Pick<QdrantClient, 'search' | 'getCollection'> {
  return (service as unknown as { client: Pick<QdrantClient, 'search' | 'getCollection'> }).client;
}

/** A plausible, fully-valid payload matching `ItaliaKBPayloadSchema`. */
function fakePayload(overrides: Partial<ItaliaKBPayload> = {}): ItaliaKBPayload {
  return {
    chunk_id: '1',
    text: 'Test text',
    page_title: 'Test',
    page_summary: '',
    category: 'culture',
    region: 'Friuli Venezia Giulia',
    comune_name: 'Trieste',
    province: 'TS',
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
    ...overrides,
  };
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
        EmbeddingsClientService,
      ],
    }).compile();

    service = module.get(QdrantService);

    // Mock embed to avoid real OpenAI calls.
    jest.spyOn(service, 'embed').mockResolvedValue(new Array(3072).fill(0));

    // Mock the internal Qdrant client search.
    mockSearch = jest.fn().mockResolvedValue([{ score: 0.9, payload: fakePayload() }]);
    getClientStub(service).search = mockSearch;
  });

  it('should search without filter when no region is provided', async () => {
    await service.search('test query', { limit: 5 });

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
    await service.search('test query', { limit: 5, region: 'Friuli Venezia Giulia' });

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

  it('falls back to QDRANT_SEARCH_LIMIT when no limit option is given', async () => {
    await service.search('test query');

    expect(mockSearch).toHaveBeenCalledWith('italia-kb', expect.objectContaining({ limit: 5 }));
  });

  it('should return mapped results with score and payload', async () => {
    const results = await service.search('test query', {
      limit: 5,
      region: 'Friuli Venezia Giulia',
    });

    expect(results).toHaveLength(1);
    expect(results[0].score).toBe(0.9);
    expect(results[0].payload.region).toBe('Friuli Venezia Giulia');
    expect(results[0].payload.text).toBe('Test text');
  });

  it('skips a hit whose payload fails schema validation and keeps the rest', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    mockSearch.mockResolvedValue([
      { score: 0.9, payload: { chunk_id: 'bad' } }, // missing every other required field
      { score: 0.8, payload: fakePayload({ chunk_id: '2' }) },
    ]);

    const results = await service.search('test query');

    expect(results).toHaveLength(1);
    expect(results[0].payload.chunk_id).toBe('2');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('failed schema validation'));
    warnSpy.mockRestore();
  });

  it('retries once on a transient Qdrant timeout, then returns the successful attempt', async () => {
    mockSearch
      .mockRejectedValueOnce(new QdrantClientTimeoutError('timed out'))
      .mockResolvedValueOnce([{ score: 0.9, payload: fakePayload() }]);

    const results = await service.search('test query');

    expect(mockSearch).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(1);
  });

  it('does not retry a non-retryable 4xx Qdrant response', async () => {
    const badRequest = new QdrantClientUnexpectedResponseError(
      'Unexpected Response: 400 (Bad Request)',
    );
    mockSearch.mockRejectedValue(badRequest);

    await expect(service.search('test query')).rejects.toBe(badRequest);
    expect(mockSearch).toHaveBeenCalledTimes(1);
  });

  it('does not retry a real ApiError-shaped 4xx (what the SDK actually throws)', async () => {
    // The SDK's fetcher throws its own unexported `ApiError` for a real
    // non-ok response, not `QdrantClientUnexpectedResponseError` — this
    // models that shape structurally (a `status` field) without importing
    // the transitive dependency that defines the real class.
    const apiError = Object.assign(new Error('Bad Request'), { status: 400 });
    mockSearch.mockRejectedValue(apiError);

    await expect(service.search('test query')).rejects.toBe(apiError);
    expect(mockSearch).toHaveBeenCalledTimes(1);
  });

  it('retries a real ApiError-shaped 5xx', async () => {
    const apiError = Object.assign(new Error('Internal Server Error'), { status: 503 });
    mockSearch
      .mockRejectedValueOnce(apiError)
      .mockResolvedValueOnce([{ score: 0.9, payload: fakePayload() }]);

    await service.search('test query');

    expect(mockSearch).toHaveBeenCalledTimes(2);
  });

  it('gives up after exhausting retries on a persistent transient failure', async () => {
    const timeout = new QdrantClientTimeoutError('timed out');
    mockSearch.mockRejectedValue(timeout);

    await expect(service.search('test query')).rejects.toBe(timeout);
    expect(mockSearch).toHaveBeenCalledTimes(2);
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

describe('QdrantService constructor', () => {
  it('passes the timeout to the QdrantClient constructor in milliseconds, unconverted', async () => {
    const actualModule =
      jest.requireActual<typeof import('@qdrant/js-client-rest')>('@qdrant/js-client-rest');
    const ActualQdrantClient = actualModule.QdrantClient;
    const ctorSpy = jest
      .spyOn(actualModule, 'QdrantClient')
      .mockImplementation(
        (...args: ConstructorParameters<typeof ActualQdrantClient>) =>
          new ActualQdrantClient(...args),
      );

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
                QDRANT_SCORE_THRESHOLD: '0.3',
                QDRANT_SEARCH_LIMIT: '5',
                OPENAI_EMBEDDINGS_MODEL: 'text-embedding-3-large',
                OPENAI_API_KEY: 'test-openai-key',
                OPENAI_EMBEDDINGS_DIM: '3072',
              };
              return env[key];
            }),
            get: jest.fn(() => undefined),
          },
        },
        EmbeddingsClientService,
      ],
    }).compile();
    module.get(QdrantService);

    expect(ctorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: QDRANT_REQUEST_TIMEOUT_MS }),
    );
    // A regression guard for the ms/seconds mixup this test exists to catch:
    // 8 would mean the value was wrongly divided down to "seconds".
    expect(ctorSpy.mock.calls[0]?.[0]?.timeout).toBeGreaterThan(1000);

    ctorSpy.mockRestore();
  });
});
