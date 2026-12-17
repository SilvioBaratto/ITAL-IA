import { Logger } from '@nestjs/common';
import type { Runnable, RunnableConfig } from '@langchain/core/runnables';
import type { BaseMessageLike } from '@langchain/core/messages';
import { createClassifyNode } from './classify.node';
import type { ChatGraphStateType } from '../chat-graph.state';
import type { QueryClassification } from '../schemas/query-classification.schema';

type ClassifierRunnable = Runnable<BaseMessageLike[], QueryClassification>;

/** Casts a minimal `{ invoke }` test double to the classifier runnable's interface. */
function asClassifierRunnable(runnable: { invoke: jest.Mock }): ClassifierRunnable {
  return runnable as unknown as ClassifierRunnable;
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

describe('createClassifyNode', () => {
  it('returns the classification on success', async () => {
    const runnable = {
      invoke: jest.fn().mockResolvedValue({ categories: ['RESTAURANT'], comune: 'Udine' }),
    };
    const node = createClassifyNode(asClassifierRunnable(runnable), new Logger());

    const result = await node(fakeState({ question: 'ristoranti a Udine' }));

    expect(result.classification).toEqual({ categories: ['RESTAURANT'], comune: 'Udine' });
  });

  it('falls back to an empty classification and logs a warning on failure, without throwing', async () => {
    const runnable = { invoke: jest.fn().mockRejectedValue(new Error('boom')) };
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const node = createClassifyNode(asClassifierRunnable(runnable), new Logger());

    const result = await node(fakeState({}));

    expect(result.classification).toEqual({ categories: [], comune: null });
    expect(warn).toHaveBeenCalled();
  });

  it('falls back to an empty classification when the structured result has an invalid category enum value', async () => {
    const runnable = {
      invoke: jest.fn().mockResolvedValue({ categories: ['NOT_A_REAL_CATEGORY'], comune: 'Udine' }),
    };
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const node = createClassifyNode(asClassifierRunnable(runnable), new Logger());

    const result = await node(fakeState({}));

    expect(result.classification).toEqual({ categories: [], comune: null });
    expect(warn).toHaveBeenCalled();
  });

  it('falls back to an empty classification when item_categories-shaped output is malformed (categories not an array)', async () => {
    const runnable = {
      invoke: jest.fn().mockResolvedValue({ categories: 'RESTAURANT', comune: null }),
    };
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const node = createClassifyNode(asClassifierRunnable(runnable), new Logger());

    const result = await node(fakeState({}));

    expect(result.classification).toEqual({ categories: [], comune: null });
    expect(warn).toHaveBeenCalled();
  });

  it('passes the RunnableConfig through to invoke so callbacks/streaming propagate', async () => {
    const runnable = { invoke: jest.fn().mockResolvedValue({ categories: [], comune: null }) };
    const node = createClassifyNode(asClassifierRunnable(runnable), new Logger());
    const config: RunnableConfig = { tags: ['test'] };

    await node(fakeState({}), config);

    expect(runnable.invoke).toHaveBeenCalledWith(expect.anything(), config);
  });
});
