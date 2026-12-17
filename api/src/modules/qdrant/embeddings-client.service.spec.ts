import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { EmbeddingsClientService } from './embeddings-client.service';

/** Builds a valid `/v1/embeddings` response body for a vector of the given length. */
function fakeEmbeddingsResponseBody(vectorLength: number): { data: { embedding: number[] }[] } {
  return { data: [{ embedding: new Array(vectorLength).fill(0.1) }] };
}

function fakeFetchResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response;
}

describe('EmbeddingsClientService', () => {
  let service: EmbeddingsClientService;
  let fetchMock: jest.Mock;
  const originalFetch = global.fetch;

  beforeEach(async () => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const module = await Test.createTestingModule({
      providers: [
        EmbeddingsClientService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: jest.fn((key: string) => {
              const env: Record<string, string> = {
                OPENAI_EMBEDDINGS_MODEL: 'text-embedding-3-large',
                OPENAI_API_KEY: 'test-openai-key',
                OPENAI_EMBEDDINGS_DIM: '3',
              };
              return env[key];
            }),
            get: jest.fn(() => undefined),
          },
        },
      ],
    }).compile();

    service = module.get(EmbeddingsClientService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns the embedding vector on a successful call', async () => {
    fetchMock.mockResolvedValue(fakeFetchResponse(200, fakeEmbeddingsResponseBody(3)));

    const embedding = await service.embed('ciao');

    expect(embedding).toEqual([0.1, 0.1, 0.1]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws without retrying when the response body does not match the expected schema', async () => {
    fetchMock.mockResolvedValue(fakeFetchResponse(200, { data: [{ notEmbedding: [] }] }));

    await expect(service.embed('ciao')).rejects.toThrow(/schema validation/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws without retrying when the vector dimension does not match OPENAI_EMBEDDINGS_DIM', async () => {
    fetchMock.mockResolvedValue(fakeFetchResponse(200, fakeEmbeddingsResponseBody(2)));

    await expect(service.embed('ciao')).rejects.toThrow(/dimension mismatch/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws without retrying on a 4xx response (malformed request, not transient)', async () => {
    fetchMock.mockResolvedValue(fakeFetchResponse(401, { error: 'invalid api key' }));

    await expect(service.embed('ciao')).rejects.toThrow(/HTTP 401/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries once on a 5xx response and succeeds on the second attempt', async () => {
    fetchMock
      .mockResolvedValueOnce(fakeFetchResponse(503, { error: 'service unavailable' }))
      .mockResolvedValueOnce(fakeFetchResponse(200, fakeEmbeddingsResponseBody(3)));

    const embedding = await service.embed('ciao');

    expect(embedding).toEqual([0.1, 0.1, 0.1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once when the call is cut short by its own request timeout', async () => {
    // Simulates what `fetch` rejects with once `AbortSignal.timeout()` fires —
    // a mocked `fetch` never actually waits out the real timeout, so this
    // runs instantly rather than over the real EMBEDDINGS_REQUEST_TIMEOUT_MS budget.
    fetchMock
      .mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'))
      .mockResolvedValueOnce(fakeFetchResponse(200, fakeEmbeddingsResponseBody(3)));

    const embedding = await service.embed('ciao');

    expect(embedding).toEqual([0.1, 0.1, 0.1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('surfaces a clear error after exhausting retries on a persistent transient failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(service.embed('ciao')).rejects.toThrow('fetch failed');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
