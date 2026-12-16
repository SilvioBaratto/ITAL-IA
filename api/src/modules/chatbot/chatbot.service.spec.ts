import { Test, TestingModule } from '@nestjs/testing';
import { ChatbotService } from './chatbot.service';
import { ChatGraphService, type ChatGraphEvent } from './graph/chat-graph.service';
import type { RagAnswerLlm } from './graph/schemas/rag-answer.schema';

const mockChatGraph = {
  stream: jest.fn(),
};

/** Builds a fake `ChatGraphService.stream()` async generator from a fixed list of events. */
function makeEventStream(events: ChatGraphEvent[]) {
  return function* () {
    for (const event of events) {
      yield event;
    }
  };
}

function makeAnswer(overrides: Partial<RagAnswerLlm> = {}): RagAnswerLlm {
  return {
    text: 'Final response text',
    images: [],
    links: [],
    map_links: [],
    tables: [],
    sources: [],
    item_categories: [],
    ...overrides,
  };
}

async function buildService(): Promise<ChatbotService> {
  const module: TestingModule = await Test.createTestingModule({
    providers: [ChatbotService, { provide: ChatGraphService, useValue: mockChatGraph }],
  }).compile();

  return module.get<ChatbotService>(ChatbotService);
}

describe('ChatbotService', () => {
  let service: ChatbotService;

  beforeEach(async () => {
    jest.clearAllMocks();
    service = await buildService();
  });

  describe('streamChat', () => {
    it('should call ChatGraphService.stream with the user question and region', async () => {
      mockChatGraph.stream.mockImplementation(
        makeEventStream([{ kind: 'answer', answer: makeAnswer() }]),
      );

      for await (const _ of service.streamChat({
        user_question: 'What to eat in Trieste?',
        region: 'Friuli Venezia Giulia',
      })) {
        /* drain */
      }

      expect(mockChatGraph.stream).toHaveBeenCalledWith(
        expect.objectContaining({
          question: 'What to eat in Trieste?',
          regionSlug: 'friuli-venezia-giulia',
          regionDisplay: 'Friuli Venezia Giulia',
        }),
        undefined,
      );
    });

    it('should default to Friuli Venezia Giulia when no region is provided', async () => {
      mockChatGraph.stream.mockImplementation(
        makeEventStream([{ kind: 'answer', answer: makeAnswer() }]),
      );

      for await (const _ of service.streamChat({ user_question: 'Test question' })) {
        /* drain */
      }

      expect(mockChatGraph.stream).toHaveBeenCalledWith(
        expect.objectContaining({
          regionSlug: 'friuli-venezia-giulia',
          regionDisplay: 'Friuli Venezia Giulia',
        }),
        undefined,
      );
    });

    it('should resolve a region name typed with a Unicode right single quote (U+2019), not just a plain apostrophe', async () => {
      mockChatGraph.stream.mockImplementation(
        makeEventStream([{ kind: 'answer', answer: makeAnswer() }]),
      );

      // iOS/macOS smart punctuation turns "d'" into "d’" (curly apostrophe).
      for await (const _ of service.streamChat({
        user_question: 'Test question',
        region: 'Valle d’Aosta',
      })) {
        /* drain */
      }

      expect(mockChatGraph.stream).toHaveBeenCalledWith(
        expect.objectContaining({
          regionSlug: 'valle-d-aosta',
          regionDisplay: "Valle d'Aosta",
        }),
        undefined,
      );
    });

    it('should yield partial chunks for each text/field event', async () => {
      mockChatGraph.stream.mockImplementation(
        makeEventStream([
          { kind: 'text', text: 'Ciao' },
          { kind: 'text', text: 'Ciao mondo' },
          { kind: 'field', field: 'images', value: [] },
          { kind: 'answer', answer: makeAnswer() },
        ]),
      );

      const chunks: object[] = [];
      for await (const chunk of service.streamChat({ user_question: 'Test' })) {
        chunks.push(chunk);
      }

      // 2 text + 1 field + 1 complete
      expect(chunks).toHaveLength(4);
      expect(chunks[0]).toMatchObject({ type: 'partial', done: false, data: { text: 'Ciao' } });
      expect(chunks[1]).toMatchObject({
        type: 'partial',
        done: false,
        data: { text: 'Ciao mondo' },
      });
      expect(chunks[2]).toMatchObject({ type: 'partial', done: false, data: { images: [] } });
    });

    it('should yield a final complete chunk with done=true built from the answer event', async () => {
      const answer = makeAnswer();
      mockChatGraph.stream.mockImplementation(makeEventStream([{ kind: 'answer', answer }]));

      const chunks: object[] = [];
      for await (const chunk of service.streamChat({ user_question: 'Test' })) {
        chunks.push(chunk);
      }

      const last = chunks[chunks.length - 1] as Record<string, unknown>;
      expect(last.type).toBe('complete');
      expect(last.done).toBe(true);
      expect((last.data as Record<string, unknown>).text).toBe('Final response text');
      expect((last.data as Record<string, unknown>).images).toEqual([]);
    });

    it('should yield a single error chunk when ChatGraphService.stream throws on the first iteration', async () => {
      mockChatGraph.stream.mockImplementation(function* () {
        throw new Error('graph unavailable');
        // Unreachable, but a generator with no `yield` isn't one: this
        // keeps the type a generator without weakening the "throws before
        // producing anything" behavior the test name describes.
        yield undefined;
      });

      const chunks: object[] = [];
      for await (const chunk of service.streamChat({ user_question: 'Test' })) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toMatchObject({ type: 'error', done: true });
    });

    it('yields a clean error chunk and does not throw when the client aborts mid-stream', async () => {
      mockChatGraph.stream.mockImplementation(function* () {
        yield { kind: 'text', text: 'partial' };
        throw new Error('aborted');
      });

      const chunks: object[] = [];
      for await (const chunk of service.streamChat({ user_question: 'Test' })) {
        chunks.push(chunk);
      }

      expect(chunks.at(-1)).toEqual(expect.objectContaining({ type: 'error', done: true }));
    });

    it('should pass conversation_history to ChatGraphService as a plain message array', async () => {
      const history = { messages: ['prev message'] };
      mockChatGraph.stream.mockImplementation(
        makeEventStream([{ kind: 'answer', answer: makeAnswer() }]),
      );

      for await (const _ of service.streamChat({
        user_question: 'Test',
        conversation_history: history,
      })) {
        /* drain */
      }

      expect(mockChatGraph.stream).toHaveBeenCalledWith(
        expect.objectContaining({ conversationHistory: ['prev message'] }),
        undefined,
      );
    });

    it('should default conversationHistory to an empty array when no history is provided', async () => {
      mockChatGraph.stream.mockImplementation(
        makeEventStream([{ kind: 'answer', answer: makeAnswer() }]),
      );

      for await (const _ of service.streamChat({ user_question: 'Test' })) {
        /* drain */
      }

      expect(mockChatGraph.stream).toHaveBeenCalledWith(
        expect.objectContaining({ conversationHistory: [] }),
        undefined,
      );
    });

    it('should forward the abort signal to ChatGraphService.stream', async () => {
      mockChatGraph.stream.mockImplementation(
        makeEventStream([{ kind: 'answer', answer: makeAnswer() }]),
      );
      const controller = new AbortController();

      for await (const _ of service.streamChat(
        { user_question: 'Test' },
        undefined,
        controller.signal,
      )) {
        /* drain */
      }

      expect(mockChatGraph.stream).toHaveBeenCalledWith(expect.anything(), controller.signal);
    });
  });
});
