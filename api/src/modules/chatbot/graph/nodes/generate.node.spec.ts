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

    const result = await node(fakeState({ question: 'cosa vedere a Trieste?' }));

    expect(result.answer).toEqual(fakeRagAnswer());
    const [messages] = runnable.invoke.mock.calls[0];
    expect(JSON.stringify(messages)).toContain('cosa vedere a Trieste?');
  });

  it('passes the RunnableConfig through to invoke so an abort signal propagates', async () => {
    const runnable = { invoke: jest.fn().mockResolvedValue(fakeRagAnswer()) };
    const node = createGenerateNode(runnable as any);
    const config = { signal: new AbortController().signal };

    await node(fakeState({}), config as any);

    expect(runnable.invoke).toHaveBeenCalledWith(expect.anything(), config);
  });

  it('propagates a runnable failure instead of swallowing it', async () => {
    const runnable = { invoke: jest.fn().mockRejectedValue(new Error('generation failed')) };
    const node = createGenerateNode(runnable as any);

    await expect(node(fakeState({}))).rejects.toThrow('generation failed');
  });

  it('throws instead of returning a structurally-invalid answer (wrong field type)', async () => {
    const runnable = {
      invoke: jest.fn().mockResolvedValue({ ...fakeRagAnswer(), images: 'not-an-array' }),
    };
    const node = createGenerateNode(runnable as any);

    await expect(node(fakeState({}))).rejects.toThrow(/schema validation/);
  });

  it('throws instead of returning an answer with a disallowed URL scheme', async () => {
    const runnable = {
      invoke: jest.fn().mockResolvedValue({
        ...fakeRagAnswer(),
        links: [{ text: 'Click me', url: 'javascript:alert(1)' }],
      }),
    };
    const node = createGenerateNode(runnable as any);

    await expect(node(fakeState({}))).rejects.toThrow(/schema validation/);
  });
});
