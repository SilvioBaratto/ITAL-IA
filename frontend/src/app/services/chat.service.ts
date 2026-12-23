import { ErrorHandler, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subscriber } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ChatRequest, StreamChunk, UserLocation } from '../models/chat.model';
import { readChunk } from './stream-chunk';

const UNAUTHORIZED = 401;
const SESSION_EXPIRED_MESSAGE = 'Sessione scaduta. Accedi di nuovo';

/** What the user is told when a request brings back no answer at all. */
export const NO_ANSWER_MESSAGE = 'Nessuna risposta dal server';

/** A failure whose message was written for the user, unlike a technical one. */
export class UserFacingError extends Error {}

// The server's text is for the log only: it is not always Italian or meant for the user.
function serverError(chunk: StreamChunk): Error {
  return new Error(chunk.data.text || 'Stream error');
}

/** Hands one line of the stream on, and says whether it ended the stream. */
function deliverLine(
  line: string,
  subscriber: Subscriber<StreamChunk>,
  errorHandler: ErrorHandler,
): boolean {
  let chunk: StreamChunk | null;
  try {
    chunk = readChunk(line);
  } catch (error) {
    // The rest of the answer is worth more than the one line that cannot be used.
    errorHandler.handleError(error);
    return false;
  }
  if (!chunk) return false;
  if (chunk.type === 'error') {
    subscriber.error(serverError(chunk));
    return true;
  }
  subscriber.next(chunk);
  if (chunk.done) subscriber.complete();
  return chunk.done;
}

async function deliverChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  subscriber: Subscriber<StreamChunk>,
  errorHandler: ErrorHandler,
): Promise<void> {
  const decoder = new TextDecoder();
  let unfinishedLine = '';
  let read = await reader.read();

  while (!read.done) {
    const lines = (unfinishedLine + decoder.decode(read.value, { stream: true })).split('\n');
    unfinishedLine = lines.pop() ?? '';
    if (lines.some((line) => deliverLine(line, subscriber, errorHandler))) return;
    read = await reader.read();
  }
  subscriber.complete();
}

/** The chat endpoint, read with `fetch` because `HttpClient` does not stream server-sent events. */
@Injectable({
  providedIn: 'root',
})
export class ChatService {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly chatEndpoint = `${environment.apiUrl}chat/`;

  /**
   * Asks a question and streams the answer. The request is sent on subscription and aborted on
   * unsubscription. An expired token is refreshed once; if that fails, the user is signed out.
   *
   * @param question - what the user asks
   * @param history - the conversation so far, one `role: text` entry per message
   * @param region - name of the region the question is about
   * @param userLocation - where the user is, if they shared it
   * @param comuneName - the comune of that location
   * @returns the chunks of the answer; it errors with a `UserFacingError` when the message may be
   *   shown to the user as it is
   */
  streamMessage(
    question: string,
    history: string[],
    region?: string,
    userLocation?: UserLocation,
    comuneName?: string,
  ): Observable<StreamChunk> {
    const body: ChatRequest = {
      user_question: question,
      conversation_history: { messages: history },
      region,
      user_location: userLocation,
      comune_name: comuneName,
    };

    return new Observable<StreamChunk>((subscriber) => {
      const controller = new AbortController();
      this.stream(body, controller.signal, subscriber).catch((error: Error) => {
        if (error.name !== 'AbortError') subscriber.error(error);
      });
      return () => controller.abort();
    });
  }

  private async stream(
    body: ChatRequest,
    signal: AbortSignal,
    subscriber: Subscriber<StreamChunk>,
  ): Promise<void> {
    const response = await this.request(body, signal);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body?.getReader();
    if (!reader) throw new UserFacingError(NO_ANSWER_MESSAGE);
    await deliverChunks(reader, subscriber, this.errorHandler);
  }

  // Mirrors `authInterceptor`, which `fetch` bypasses: on 401, refresh once and try again.
  private async request(body: ChatRequest, signal: AbortSignal): Promise<Response> {
    const response = await this.post(body, signal, this.authService.getAccessToken());
    if (response.status !== UNAUTHORIZED) return response;
    const token = await this.authService.refreshSession();
    if (!token) return this.endSession();
    return this.post(body, signal, token);
  }

  private post(body: ChatRequest, signal: AbortSignal, token: string | null): Promise<Response> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(`${this.chatEndpoint}stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  }

  private async endSession(): Promise<never> {
    await this.authService.logout();
    this.router.navigate(['/login'], { replaceUrl: true });
    throw new UserFacingError(SESSION_EXPIRED_MESSAGE);
  }
}
