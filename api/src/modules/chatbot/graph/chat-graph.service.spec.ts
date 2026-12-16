import {
  BaseChatModel,
  type BaseChatModelCallOptions,
} from '@langchain/core/language_models/chat_models';
import { AIMessage, AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk, type ChatResult } from '@langchain/core/outputs';
import { RunnableLambda, type RunnableConfig } from '@langchain/core/runnables';
import {
  ChatGraphService,
  STRUCTURED_OUTPUT_NAMES,
  type ChatGraphEvent,
  type ChatGraphInput,
} from './chat-graph.service';
import type { RagAnswerLlm } from './schemas/rag-answer.schema';

/**
 * Call-specific options this fake model reads its scripted answer from.
 * Passed per-invocation (never stored on the instance), so concurrent calls
 * can't race on which text belongs to which call.
 */
interface ScriptedCallOptions extends BaseChatModelCallOptions {
  scriptedResponseText?: string;
}

/**
 * Fake `ChatOpenAI`-shaped chat model for exercising `ChatGraphService`
 * without the real OpenAI client.
 *
 * `ChatGraphService` builds two runnables (classify, generate) off one
 * shared model instance, exactly like production does off one `ChatOpenAI`.
 * A fake with a single shared response counter would let a concurrent
 * classify call and generate call race for each other's queue slot and get
 * the wrong shape of scripted answer, corrupting the run in a way that has
 * nothing to do with the concurrency behavior this test actually pins.
 *
 * This fake instead routes `withStructuredOutput`'s `config.name` to an
 * independent response queue per name, and threads the chosen response
 * through `ScriptedCallOptions` on the `invoke()` call itself rather than
 * through shared mutable instance state, so two overlapping calls — of the
 * same name or different names — can never see each other's script.
 */
class ScriptedStructuredChatModel extends BaseChatModel<ScriptedCallOptions> {
  private readonly nextIndexByName = new Map<string, number>();

  constructor(private readonly queuedResponsesByName: Record<string, string[]>) {
    super({});
  }

  _llmType(): string {
    return 'scripted-structured-fake';
  }

  async _generate(
    _messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): Promise<ChatResult> {
    const text = options.scriptedResponseText ?? '';
    return { generations: [{ message: new AIMessage(text), text }] };
  }

  async *_streamResponseChunks(
    _messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): AsyncGenerator<ChatGenerationChunk> {
    const text = options.scriptedResponseText ?? '';
    for (const character of text) {
      yield new ChatGenerationChunk({
        message: new AIMessageChunk({ content: character }),
        text: character,
      });
    }
  }

  withStructuredOutput<RunOutput>(_schema: unknown, config?: { name?: string }) {
    const name = config?.name ?? 'default';
    return RunnableLambda.from(async (input: unknown, runConfig?: RunnableConfig) => {
      const scriptedResponseText = this.takeNextResponse(name);
      const message = await this.invoke(
        input as BaseMessage[],
        {
          ...runConfig,
          scriptedResponseText,
        } as ScriptedCallOptions,
      );
      const content = typeof message.content === 'string' ? message.content : '';
      return JSON.parse(content) as RunOutput;
    });
  }

  /**
   * Hands out the next response queued for `name`, advancing that name's own
   * counter. The read-then-write is a single synchronous statement pair with
   * no `await` in between, so it is atomic with respect to any other
   * in-flight call on this same event loop — the mechanism this whole fake
   * relies on to stay race-free under concurrency.
   */
  private takeNextResponse(name: string): string {
    const queue = this.queuedResponsesByName[name] ?? [];
    const index = this.nextIndexByName.get(name) ?? 0;
    this.nextIndexByName.set(name, Math.min(index + 1, queue.length - 1));
    return queue[index];
  }
}

/** Builds a `ScriptedStructuredChatModel` scripted to answer `ChatGraphService`'s two `withStructuredOutput` calls by name. */
function buildFakeStructuredChatModel(responses: {
  classification?: Array<Record<string, unknown>>;
  answers?: RagAnswerLlm[];
}): ScriptedStructuredChatModel {
  return new ScriptedStructuredChatModel({
    [STRUCTURED_OUTPUT_NAMES.CLASSIFICATION]: (
      responses.classification ?? [{ categories: [], comune: null }]
    ).map((classification) => JSON.stringify(classification)),
    [STRUCTURED_OUTPUT_NAMES.RAG_ANSWER]: (responses.answers ?? [fakeRagAnswer()]).map((answer) =>
      JSON.stringify(answer),
    ),
  });
}

/** Builds a plausible full `RagAnswerLlm` value for tests. */
function fakeRagAnswer(overrides: Partial<RagAnswerLlm> = {}): RagAnswerLlm {
  return {
    text: 'Risposta di prova in italiano.',
    images: [],
    links: [],
    map_links: [],
    tables: [],
    sources: [],
    item_categories: [],
    ...overrides,
  };
}

/** Builds a plausible full `ChatGraphInput` for tests, with the given fields overridden. */
function fakeInput(overrides: Partial<ChatGraphInput> = {}): ChatGraphInput {
  return {
    question: 'cosa vedere a Udine?',
    regionSlug: 'friuli-venezia-giulia',
    regionDisplay: 'Friuli-Venezia Giulia',
    requestDatetime: '2026-12-15T10:00:00.000Z',
    conversationHistory: [],
    userLocation: null,
    requestComune: null,
    ...overrides,
  };
}

/** Drains an async generator of `ChatGraphEvent`s into an array. */
async function collect(events: AsyncGenerator<ChatGraphEvent>): Promise<ChatGraphEvent[]> {
  const collected: ChatGraphEvent[] = [];
  for await (const event of events) {
    collected.push(event);
  }
  return collected;
}

describe('ChatGraphService', () => {
  it('streams text events as the generate node tokens arrive, then one answer event', async () => {
    const answer = fakeRagAnswer({ text: 'Udine ha un bellissimo castello.' });
    const fakeModel = buildFakeStructuredChatModel({ answers: [answer] });
    const qdrant = { search: jest.fn().mockResolvedValue([{ score: 1, payload: {} }]) };
    const service = new ChatGraphService(fakeModel as any, qdrant as any);

    const events = await collect(service.stream(fakeInput()));

    expect(events.some((event) => event.kind === 'text')).toBe(true);
    expect(events.at(-1)).toEqual({ kind: 'answer', answer });
  });

  it('two concurrent stream() calls do not leak assembler state into each other', async () => {
    const answerA = fakeRagAnswer({ text: 'Risposta per A.' });
    const answerB = fakeRagAnswer({ text: 'Risposta per B.' });
    const fakeModel = buildFakeStructuredChatModel({ answers: [answerA, answerB] });
    const qdrant = { search: jest.fn().mockResolvedValue([]) };
    const service = new ChatGraphService(fakeModel as any, qdrant as any);

    const [eventsA, eventsB] = await Promise.all([
      collect(service.stream(fakeInput({ question: 'A' }))),
      collect(service.stream(fakeInput({ question: 'B' }))),
    ]);

    const textA = eventsA
      .filter((event): event is { kind: 'text'; text: string } => event.kind === 'text')
      .at(-1)?.text;
    const textB = eventsB
      .filter((event): event is { kind: 'text'; text: string } => event.kind === 'text')
      .at(-1)?.text;

    const resolvedAnswerA = eventsA.find(
      (event): event is { kind: 'answer'; answer: RagAnswerLlm } => event.kind === 'answer',
    )?.answer;
    const resolvedAnswerB = eventsB.find(
      (event): event is { kind: 'answer'; answer: RagAnswerLlm } => event.kind === 'answer',
    )?.answer;

    // Which call draws which scripted slot is a race (both read the fake
    // model's shared, per-name queue), so only their mutual distinctness is
    // pinned here, not which specific script either one lands on. The real
    // point of this test: each stream's own streamed text must match its
    // own resolved answer, not the other call's — that is what a shared
    // (rather than per-call) assembler would break.
    expect(textA).not.toBe(textB);
    expect(resolvedAnswerA).not.toEqual(resolvedAnswerB);
    expect(textA).toBe(resolvedAnswerA?.text);
    expect(textB).toBe(resolvedAnswerB?.text);
    expect([answerA, answerB]).toContainEqual(resolvedAnswerA);
    expect([answerA, answerB]).toContainEqual(resolvedAnswerB);
  });

  it('retries retrieval relaxed when the filtered search starves, then still answers', async () => {
    const answer = fakeRagAnswer({ text: 'Ecco alcuni posti nella zona.' });
    const fakeModel = buildFakeStructuredChatModel({
      classification: [{ categories: ['RESTAURANT'], comune: null }],
      answers: [answer],
    });
    const search = jest
      .fn()
      .mockResolvedValueOnce([]) // filtered attempt: no chunks, triggers the relaxed retry
      .mockResolvedValueOnce([{ score: 1, payload: {} }]); // relaxed attempt: region-only, finds something
    const qdrant = { search };
    const service = new ChatGraphService(fakeModel as any, qdrant as any);

    const events = await collect(service.stream(fakeInput()));

    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[0][3]).toEqual(['RESTAURANT']);
    expect(search.mock.calls[1][3]).toBeUndefined();
    expect(search.mock.calls[1][4]).toBeUndefined();
    expect(events.at(-1)).toEqual({ kind: 'answer', answer });
  });
});
