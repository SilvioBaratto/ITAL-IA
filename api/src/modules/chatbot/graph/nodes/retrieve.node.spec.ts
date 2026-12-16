import { createRetrieveNode, createRetrieveRelaxedNode, shouldRelax } from './retrieve.node';
import type { IQdrantService } from '../../../qdrant/qdrant.interface';
import type { ChatGraphStateType } from '../chat-graph.state';

/** Casts a minimal `{ search }` test double to the node factories' `IQdrantService` parameter. */
function asQdrantService(qdrant: { search: jest.Mock }): IQdrantService {
  return qdrant as unknown as IQdrantService;
}

/** Builds a plausible full `ChatGraphStateType` for tests, with the given fields overridden. */
function fakeState(overrides: Partial<ChatGraphStateType>): ChatGraphStateType {
  return {
    question: 'cosa vedere a Udine?',
    regionSlug: 'friuli-venezia-giulia',
    regionDisplay: 'Friuli-Venezia Giulia',
    requestDatetime: '2026-12-15T10:00:00.000Z',
    conversationHistory: [],
    userLocation: null,
    requestComune: null,
    classification: { categories: [], comune: null },
    effectiveComune: null,
    chunks: [],
    relaxed: false,
    answer: null,
    ...overrides,
  };
}

describe('createRetrieveNode', () => {
  it('calls search with the configured default limit, region slug, category filter from classification, and classifier comune when present', async () => {
    const qdrant = { search: jest.fn().mockResolvedValue([]) };
    const node = createRetrieveNode(asQdrantService(qdrant));

    await node(
      fakeState({
        regionSlug: 'friuli-venezia-giulia',
        classification: { categories: ['RESTAURANT'], comune: 'Udine' },
        requestComune: 'Trieste',
      }),
    );

    // `limit` is absent from the options object, leaving `QdrantService.search()`'s
    // own default (driven by `QDRANT_SEARCH_LIMIT`) in charge of it, instead of
    // this node silently overriding the configured value.
    expect(qdrant.search).toHaveBeenCalledWith(expect.any(String), {
      region: 'friuli-venezia-giulia',
      categories: ['RESTAURANT'],
      comuneName: 'Udine',
    });
  });

  it('passes undefined category filter when classification.categories is empty', async () => {
    const qdrant = { search: jest.fn().mockResolvedValue([]) };
    const node = createRetrieveNode(asQdrantService(qdrant));

    await node(
      fakeState({
        classification: { categories: [], comune: null },
        requestComune: null,
      }),
    );

    expect(qdrant.search).toHaveBeenCalledWith(expect.any(String), {
      region: expect.any(String),
      categories: undefined,
      comuneName: undefined,
    });
  });

  it('falls back to requestComune when the classifier comune is whitespace-only', async () => {
    const qdrant = { search: jest.fn().mockResolvedValue([]) };
    const node = createRetrieveNode(asQdrantService(qdrant));

    await node(
      fakeState({
        classification: { categories: [], comune: '   ' },
        requestComune: 'Trieste',
      }),
    );

    expect(qdrant.search).toHaveBeenCalledWith(expect.any(String), {
      region: expect.any(String),
      categories: undefined,
      comuneName: 'Trieste',
    });
  });
});

describe('createRetrieveRelaxedNode', () => {
  it('drops the category and comune filters, keeps region only, and leaves the limit to QdrantService default', async () => {
    const qdrant = {
      search: jest.fn().mockResolvedValue([{ score: 1, payload: {} }]),
    };
    const node = createRetrieveRelaxedNode(asQdrantService(qdrant));

    const result = await node(
      fakeState({
        regionSlug: 'r',
        classification: { categories: ['RESTAURANT'], comune: 'X' },
      }),
    );

    expect(qdrant.search).toHaveBeenCalledWith(expect.any(String), { region: 'r' });
    expect(result.relaxed).toBe(true);
  });
});

describe('shouldRelax', () => {
  it('routes to retrieve_relaxed when chunks are empty and a filter was applied', () => {
    expect(
      shouldRelax(
        fakeState({
          chunks: [],
          classification: { categories: ['RESTAURANT'], comune: null },
        }),
      ),
    ).toBe('retrieve_relaxed');

    expect(
      shouldRelax(
        fakeState({
          chunks: [],
          effectiveComune: 'Udine',
          classification: { categories: [], comune: null },
        }),
      ),
    ).toBe('retrieve_relaxed');
  });

  it('routes to generate when chunks are non-empty, or when empty but no filter was applied', () => {
    expect(
      shouldRelax(
        fakeState({
          chunks: [{ score: 1, payload: {} } as any],
          classification: { categories: ['RESTAURANT'], comune: null },
        }),
      ),
    ).toBe('generate');

    expect(
      shouldRelax(
        fakeState({
          chunks: [],
          classification: { categories: [], comune: null },
          effectiveComune: null,
        }),
      ),
    ).toBe('generate');
  });
});
