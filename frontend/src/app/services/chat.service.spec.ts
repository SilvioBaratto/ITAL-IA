import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, toArray } from 'rxjs';
import type { MockInstance } from 'vitest';
import { ChatService } from './chat.service';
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

  it('errors when response body is null', async () => {
    setup();
    fetchSpy.mockReturnValue(Promise.resolve(new Response(null, { status: 200 })));

    await expect(collectChunks(service.streamMessage('q', []))).rejects.toHaveProperty(
      'message',
      'No response body',
    );
  });

  it('errors when a chunk has type="error"', async () => {
    setup();
    const errorChunk: StreamChunk = { type: 'error', data: { text: 'Internal error' }, done: false };
    fetchSpy.mockReturnValue(Promise.resolve(makeStreamResponse(sseLines(errorChunk))));

    await expect(collectChunks(service.streamMessage('q', []))).rejects.toHaveProperty(
      'message',
      'Internal error',
    );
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

  it('does not error after unsubscription (AbortError is suppressed)', async () => {
    setup();
    const neverEnding = new ReadableStream({ start() {} });
    fetchSpy.mockReturnValue(Promise.resolve(new Response(neverEnding, { status: 200 })));

    let errored = false;
    const sub = service.streamMessage('q', []).subscribe({
      error: () => { errored = true; },
    });

    await wait(10);
    sub.unsubscribe();
    await wait(50);

    expect(errored).toBe(false);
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

      await expect(collectChunks(service.streamMessage('q', []))).rejects.toHaveProperty(
        'message',
        'Session expired. Please log in again.',
      );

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
