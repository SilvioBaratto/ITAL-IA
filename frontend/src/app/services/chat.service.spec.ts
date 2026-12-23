import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, toArray } from 'rxjs';
import type { MockInstance } from 'vitest';
import { ChatService, UserFacingError } from './chat.service';
import { AuthService } from './auth.service';
import { StreamChunk } from '../models/chat.model';
import { environment } from '../../environments/environment';

const STREAM_URL = `${environment.apiUrl}chat/stream`;

function sseLines(...chunks: StreamChunk[]): string[] {
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n`);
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

describe('ChatService', () => {
  let service: ChatService;
  let fetchSpy: MockInstance<typeof fetch>;
  let authSpy: ReturnType<typeof makeAuthSpy>;
  let router: Router;

  function setup(token: string | null = 'test-token'): void {
    authSpy = makeAuthSpy();
    authSpy.getAccessToken.mockReturnValue(token);
    authSpy.refreshSession.mockReturnValue(Promise.resolve(null));
    authSpy.logout.mockReturnValue(Promise.resolve());

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: AuthService, useValue: authSpy },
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

  it('skips malformed SSE lines and continues to valid chunks', async () => {
    setup();
    const lines = [
      'data: {broken-json\n',
      `data: ${JSON.stringify({ type: 'complete', data: { text: 'ok' }, done: true })}\n`,
    ];
    fetchSpy.mockReturnValue(Promise.resolve(makeStreamResponse(lines)));

    const received = await collectChunks(service.streamMessage('q', []));

    expect(received.length).toBe(1);
    expect(received[0].data.text).toBe('ok');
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
