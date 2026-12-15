import { createGenerateNode } from './generate.node';
import type { ChatGraphStateType } from '../chat-graph.state';
import type { RagAnswerLlm } from '../schemas/rag-answer.schema';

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

/** Builds a plausible full `RagAnswerLlm` value for tests. */
function fakeRagAnswer(): RagAnswerLlm {
  return {
    text: 'Risposta di prova in italiano.',
    images: [],
    links: [],
    map_links: [],
    tables: [],
    sources: [],
    item_categories: [],
  };
}

describe('createGenerateNode', () => {
  it('builds the RAG prompt from state and returns the structured answer', async () => {
    const runnable = { invoke: jest.fn().mockResolvedValue(fakeRagAnswer()) };
    const node = createGenerateNode(runnable as any);

    const result = await node(fakeState({ question: 'q' }));

    expect(result.answer).toEqual(fakeRagAnswer());
    expect(runnable.invoke).toHaveBeenCalled();
  });
});
