import { TestBed } from '@angular/core/testing';
import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, toArray } from 'rxjs';
import type { MockInstance } from 'vitest';
import { ChatService, UserFacingError } from './chat.service';
import { AuthService } from './auth.service';
import { StreamChunk } from '../models/chat.model';
import { environment } from '../../environments/environment';

const STREAM_URL = `${environment.apiUrl}chat/stream`;

/** A string is sent as the data of its event as it stands; anything else is written out as JSON. */
function sseLines(...events: (string | object)[]): string[] {
  return events.map(
    (event) => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n`,
  );
}

function makeStreamResponse(lines: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const encoded = lines.map((l) => encoder.encode(l));
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < encoded.length) {
        controller.enqueue(encoded[index++]);
      } else {
        controller.close();
      }
    },
  });
  return new Response(stream, { status });
}

function makeAuthSpy() {
  return {
    getAccessToken: vi.fn<AuthService['getAccessToken']>(),
    refreshSession: vi.fn<AuthService['refreshSession']>(),
    logout: vi.fn<AuthService['logout']>(),
  };
}

function collectChunks(stream$: Observable<StreamChunk>): Promise<StreamChunk[]> {
  return firstValueFrom(stream$.pipe(toArray()));
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function failureOf(stream$: Observable<StreamChunk>): Promise<unknown> {
  return collectChunks(stream$).then(
    () => null,
    (error: unknown) => error,
  );
}

function errorChunkWithoutText(): Promise<Response> {
  const chunk: StreamChunk = { type: 'error', data: {}, done: true };
  return Promise.resolve(makeStreamResponse(sseLines(chunk)));
}

const COMPLETE: StreamChunk = { type: 'complete', data: { text: 'Il Friuli' }, done: true };

const partialWith = (data: object) => ({ type: 'partial', data, done: false });

const UNUSABLE_EVENTS: [string, string | object][] = [
  ['text that is no JSON', '{"type":"partial"'],
  ['nothing', 'null'],
  ['an unknown type', { type: 'progress', data: {}, done: false }],
  ['a done that is no boolean', { type: 'partial', data: {}, done: 'no' }],
  ['no data', { type: 'partial', done: false }],
  ['data that is no object', { type: 'partial', data: 'Il', done: false }],
  ['a text that is no string', partialWith({ text: 5 })],
  ['a list that is no array', partialWith({ sources: {} })],
  ['an item that is no object', partialWith({ images: [null] })],
  ['an image without a description', partialWith({ images: [{ url: 'https://a.example/a' }] })],
  ['a link without a text', partialWith({ links: [{ url: 'https://a.example' }] })],
  ['a script address', partialWith({ links: [{ text: 'a', url: 'javascript:alert(1)' }] })],
  ['a data address', partialWith({ sources: [{ title: 'a', url: 'data:text/html,x' }] })],
  ['an address that is no string', partialWith({ sources: [{ title: 'a', url: {} }] })],
  ['a place without a name', partialWith({ map_links: [{ maps_url: 'https://a.example' }] })],
  ['table headers that are no list', partialWith({ tables: [{ headers: 'Vino', rows: [] }] })],
  ['table rows that are no lists', partialWith({ tables: [{ headers: [], rows: ['a'] }] })],
  ['a category without a name', partialWith({ item_categories: [{ category: 'WINE' }] })],
];

const EMPTY_ANSWER = {
  text: '',
  images: [],
  links: [],
  map_links: [],
  tables: [],
  sources: [],
  item_categories: [],
};

const API_CHUNKS: [string, StreamChunk][] = [
  ['a growing text', { type: 'partial', data: { text: 'Il' }, done: false }],
  ['one empty list', { type: 'partial', data: { links: [] }, done: false }],
  ['an answer with nothing in it', { type: 'complete', data: EMPTY_ANSWER, done: true }],
  [
    'an answer with everything in it',
    {
      type: 'complete',
      done: true,
      data: {
        text: 'Il Friuli [1]',
        images: [{ url: 'https://a.example/a.webp', alt: '' }],
        links: [{ text: 'Strada', url: 'http://a.example' }],
        map_links: [{ place_name: 'Enoteca', address: '', maps_url: 'https://a.example/m' }],
        tables: [{ title: 'Vini', headers: ['Vino'], rows: [['Friulano'], []] }],
        sources: [{ title: 'Guida', url: 'https://a.example/g' }],
        item_categories: [{ name: 'Enoteca', category: 'WINE' }],
      },
    },
  ],
];

describe('ChatService', () => {
  let service: ChatService;
  let fetchSpy: MockInstance<typeof fetch>;
  let authSpy: ReturnType<typeof makeAuthSpy>;
  let router: Router;
  let handleError: ReturnType<typeof vi.fn>;

  function streaming(...lines: string[]): Promise<StreamChunk[]> {
    fetchSpy.mockReturnValue(Promise.resolve(makeStreamResponse(lines)));
    return collectChunks(service.streamMessage('q', []));
  }

  function setup(token: string | null = 'test-token'): void {
    authSpy = makeAuthSpy();
    authSpy.getAccessToken.mockReturnValue(token);
    authSpy.refreshSession.mockReturnValue(Promise.resolve(null));
    authSpy.logout.mockReturnValue(Promise.resolve());
    handleError = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: AuthService, useValue: authSpy },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });

    service = TestBed.inject(ChatService);
    router = TestBed.inject(Router);
    // Vitest spies call through by default: an unstubbed call must not reach the network.
    fetchSpy = vi.spyOn(window, 'fetch').mockRejectedValue(new Error('fetch is not stubbed'));
  }

  // Spies outlive their spec, and every spec file shares one global scope.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emits each chunk and completes on done=true', async () => {
    setup();
    const chunks: StreamChunk[] = [
      { type: 'partial', data: { text: 'Hello' }, done: false },
      { type: 'complete', data: { text: 'Hello world' }, done: true },
    ];
    fetchSpy.mockReturnValue(Promise.resolve(makeStreamResponse(sseLines(...chunks))));

    const received = await collectChunks(service.streamMessage('question', []));

    expect(received.length).toBe(2);
    expect(received[0].data.text).toBe('Hello');
    expect(received[1].data.text).toBe('Hello world');
  });

  it('sends Authorization header when a token is available', async () => {
    setup('my-token');
    fetchSpy.mockReturnValue(
      Promise.resolve(makeStreamResponse(sseLines({ type: 'complete', data: {}, done: true }))),
    );

    await collectChunks(service.streamMessage('q', []));

    const headers = fetchSpy.mock.lastCall![1]!.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer my-token');
  });

  it('omits Authorization header when no token is available', async () => {
    setup(null);
    fetchSpy.mockReturnValue(
      Promise.resolve(makeStreamResponse(sseLines({ type: 'complete', data: {}, done: true }))),
    );

    await collectChunks(service.streamMessage('q', []));

    const headers = fetchSpy.mock.lastCall![1]!.headers as Record<string, string>;
    expect(headers['Authorization']).toBeUndefined();
  });

  it('sends Content-Type: application/json', async () => {
    setup();
    fetchSpy.mockReturnValue(
      Promise.resolve(makeStreamResponse(sseLines({ type: 'complete', data: {}, done: true }))),
    );

    await collectChunks(service.streamMessage('q', []));

    const headers = fetchSpy.mock.lastCall![1]!.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('includes the region field in the request body when provided', async () => {
    setup();
    fetchSpy.mockReturnValue(
      Promise.resolve(makeStreamResponse(sseLines({ type: 'complete', data: {}, done: true }))),
    );

    await collectChunks(service.streamMessage('q', [], 'toscana'));

    const body = JSON.parse(fetchSpy.mock.lastCall![1]!.body as string);
    expect(body.region).toBe('toscana');
  });

  it('sends the question as user_question', async () => {
    setup();
    fetchSpy.mockReturnValue(
      Promise.resolve(makeStreamResponse(sseLines({ type: 'complete', data: {}, done: true }))),
    );

    await collectChunks(service.streamMessage('What to visit?', ['prev']));

    const body = JSON.parse(fetchSpy.mock.lastCall![1]!.body as string);
    expect(body.user_question).toBe('What to visit?');
    expect(body.conversation_history.messages).toEqual(['prev']);
  });

  it('posts to the correct stream endpoint', async () => {
    setup();
    fetchSpy.mockReturnValue(
      Promise.resolve(makeStreamResponse(sseLines({ type: 'complete', data: {}, done: true }))),
    );

    await collectChunks(service.streamMessage('q', []));

    expect(fetchSpy.mock.lastCall![0]).toBe(STREAM_URL);
  });

  it('errors with HTTP status message on a non-2xx response', async () => {
    setup();
    fetchSpy.mockReturnValue(Promise.resolve(new Response(null, { status: 403 })));

    await expect(collectChunks(service.streamMessage('q', []))).rejects.toHaveProperty(
      'message',
      'HTTP 403',
    );
  });

  it.each(UNUSABLE_EVENTS)('passes over and reports an event with %s', async (_, event) => {
    setup();

    const received = await streaming(...sseLines(event, COMPLETE));

    expect(received).toEqual([COMPLETE]);
    expect(handleError).toHaveBeenCalledOnce();
    // The fixed words only: what the event held is the model's, and not for a log.
    expect(handleError.mock.lastCall![0]).toStrictEqual(new Error('Malformed chat stream event'));
  });

  it.each(API_CHUNKS)('takes %s as the API sends it', async (_, chunk) => {
    setup();

    const received = await streaming(...sseLines(chunk, COMPLETE));

    expect(received).toEqual(chunk.done ? [chunk] : [chunk, COMPLETE]);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('leaves out a category it does not know, and keeps the rest of the answer', async () => {
    setup();
    const known = { name: 'Cantina', category: 'WINE' };
    const data = {
      text: 'Il Collio',
      item_categories: [known, { name: 'Lago', category: 'LAKE' }, { name: 'Bar' }],
    };

    const received = await streaming(...sseLines({ type: 'complete', done: true, data }));

    expect(received.map((chunk) => chunk.data)).toEqual([
      { text: 'Il Collio', item_categories: [known] },
    ]);
  });

  it('says nothing about lines that are no events', async () => {
    setup();

    const received = await streaming('\n', ': ping\n', 'event: answer\n', ...sseLines(COMPLETE));

    expect(received).toEqual([COMPLETE]);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('ends on a server error that comes without any data', async () => {
    setup();

    const failure = streaming(...sseLines({ type: 'error', done: true }));

    await expect(failure).rejects.toHaveProperty('message', 'Stream error');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('tells the user when the response has no body', async () => {
    setup();
    fetchSpy.mockReturnValue(Promise.resolve(new Response(null, { status: 200 })));

    const failure = await failureOf(service.streamMessage('q', []));

    expect(failure).toBeInstanceOf(UserFacingError);
    expect(failure).toHaveProperty('message', 'Nessuna risposta dal server');
  });

  it('keeps the text of a server error for the log, not for the user', async () => {
    setup();
    const errorChunk: StreamChunk = {
      type: 'error',
      data: { text: 'Error generating response' },
      done: true,
    };
    fetchSpy.mockReturnValue(Promise.resolve(makeStreamResponse(sseLines(errorChunk))));

    const failure = await failureOf(service.streamMessage('q', []));

    expect(failure).not.toBeInstanceOf(UserFacingError);
    expect(failure).toHaveProperty('message', 'Error generating response');
  });

  it.each([
    ['an HTTP status', () => Promise.resolve(new Response(null, { status: 500 }))],
    ['a server error without a text', () => errorChunkWithoutText()],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('keeps %s out of what is shown to the user', async (_, respond) => {
    setup();
    fetchSpy.mockImplementation(respond);

    const failure = await failureOf(service.streamMessage('q', []));

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(UserFacingError);
  });

  it('aborts the request on unsubscription', async () => {
    setup();
    const neverEnding = new ReadableStream({ start() {} });
    fetchSpy.mockReturnValue(Promise.resolve(new Response(neverEnding, { status: 200 })));
    const subscription = service.streamMessage('q', []).subscribe();
    await wait(10);
    const signal = fetchSpy.mock.lastCall![1]!.signal!;
    expect(signal.aborted).toBe(false);

    subscription.unsubscribe();

    expect(signal.aborted).toBe(true);
  });

  describe('401 token refresh retry', () => {
    it('retries with new token after 401 and completes successfully', async () => {
      setup('expired-token');
      const newToken = 'fresh-token';
      authSpy.refreshSession.mockReturnValue(Promise.resolve(newToken));

      const successChunk: StreamChunk = { type: 'complete', data: { text: 'ok' }, done: true };
      fetchSpy
        .mockReturnValueOnce(Promise.resolve(new Response(null, { status: 401 })))
        .mockReturnValueOnce(Promise.resolve(makeStreamResponse(sseLines(successChunk))));

      await collectChunks(service.streamMessage('q', []));

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const retryHeaders = fetchSpy.mock.calls[1][1]!.headers as Record<string, string>;
      expect(retryHeaders['Authorization']).toBe(`Bearer ${newToken}`);
    });

    it('logs out and redirects to /login when refresh returns null', async () => {
      setup('expired-token');
      authSpy.refreshSession.mockReturnValue(Promise.resolve(null));
      fetchSpy.mockReturnValue(Promise.resolve(new Response(null, { status: 401 })));

      const navigateSpy = vi.spyOn(router, 'navigate').mockReturnValue(Promise.resolve(true));

      const failure = await failureOf(service.streamMessage('q', []));

      expect(failure).toBeInstanceOf(UserFacingError);
      expect(failure).toHaveProperty('message', 'Sessione scaduta. Accedi di nuovo');
      expect(authSpy.logout).toHaveBeenCalled();
      expect(navigateSpy).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    });

    it('does not retry on non-401 errors', async () => {
      setup();
      fetchSpy.mockReturnValue(Promise.resolve(new Response(null, { status: 403 })));

      await expect(collectChunks(service.streamMessage('q', []))).rejects.toHaveProperty(
        'message',
        'HTTP 403',
      );

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(authSpy.refreshSession).not.toHaveBeenCalled();
    });
  });
});
