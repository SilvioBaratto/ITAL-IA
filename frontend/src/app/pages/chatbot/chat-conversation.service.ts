import {
  computed,
  DestroyRef,
  effect,
  ErrorHandler,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription } from 'rxjs';

import { ChatMessage, QUESTION_MAX_LENGTH, StreamChunk } from '../../models/chat.model';
import { ChatActionsService } from '../../services/chat-actions.service';
import { ChatService, NO_ANSWER_MESSAGE, UserFacingError } from '../../services/chat.service';
import { ExploreService } from '../../services/explore.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { cutToLength } from '../../shared/cut-to-length';
import {
  announcementOf,
  hasNothingToShow,
  historyOf,
  pendingAnswer,
  questionMessage,
  withChunk,
} from './chat-messages';
import { followUpSuggestions } from './follow-up-suggestions';

const FAILURE_MESSAGE = 'Qualcosa è andato storto. Riprova';
const ANSWERING_ANNOUNCEMENT = 'Generazione risposta in corso...';

/**
 * The conversation on the chat page and the answer being streamed into it. It starts over with
 * every new chat and every change of region, and goes away with the page that provides it.
 */
@Injectable()
export class ChatConversationService {
  private readonly chatService = inject(ChatService);
  private readonly geolocation = inject(GeolocationService);
  private readonly regionService = inject(RegionService);
  private readonly exploreService = inject(ExploreService);
  private readonly chatActions = inject(ChatActionsService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly destroyRef = inject(DestroyRef);

  private readonly messageList = signal<ChatMessage[]>([]);
  private readonly answering = signal(false);
  private readonly completedSummary = signal('');
  private answerStream?: Subscription;

  readonly messages = this.messageList.asReadonly();
  readonly isAnswering = this.answering.asReadonly();
  /** What a screen reader is told about the answer on its way or just completed. */
  readonly announcement = computed(() =>
    this.answering() ? ANSWERING_ANNOUNCEMENT : this.completedSummary(),
  );

  constructor() {
    // By id: the region list arriving from the server replaces the selected region by an equal one.
    const regionId = computed(() => this.regionService.selectedRegion().id);
    effect(() => {
      regionId();
      this.chatActions.newChatRequests();
      untracked(() => this.reset());
    });
  }

  /**
   * Asks a question and streams the answer into the conversation. It empties the composer's draft
   * if that is the question being asked. A question longer than the API accepts is shortened to
   * that length, and shown as sent. A blank question, or one asked while an answer is on its way,
   * is ignored.
   *
   * @param question - what to ask
   * @param lang - set when the question comes from a prompt whose language is known
   */
  send(question: string, lang?: string): void {
    const typed = question.trim();
    const text = cutToLength(typed, QUESTION_MAX_LENGTH);
    if (!text || this.answering()) return;

    const asked = questionMessage(text, lang);
    const answer = pendingAnswer();
    const earlier = this.messageList().map((message) => ({ ...message, suggestions: undefined }));
    this.messageList.set([...earlier, asked, answer]);
    // A suggested or repeated question must not cost the user what they were typing.
    if (this.chatActions.draft().trim() === typed) this.chatActions.draft.set('');
    this.completedSummary.set('');
    this.answering.set(true);
    this.stream(text, answer.id, historyOf([...earlier, asked]));
  }

  /**
   * Asks a failed question again, in place of the failed exchange. It does nothing while an answer
   * is on its way.
   *
   * @param failedAnswerId - the error message whose question is to be asked again
   */
  retry(failedAnswerId: string): void {
    const messages = this.messageList();
    const failed = messages.findIndex(
      (message) => message.id === failedAnswerId && message.isError,
    );
    const question = messages[failed - 1];
    if (this.answering() || question?.role !== 'user') return;

    this.messageList.set(messages.filter((_, index) => index !== failed && index !== failed - 1));
    this.send(question.content, question.lang);
  }

  private reset(): void {
    this.answerStream?.unsubscribe();
    this.messageList.set([]);
    this.answering.set(false);
    this.completedSummary.set('');
  }

  private stream(question: string, answerId: string, history: string[]): void {
    this.answerStream = this.requestAnswer(question, history)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (chunk) => this.update(answerId, (answer) => withChunk(answer, chunk)),
        error: (error: unknown) => this.fail(answerId, error),
        complete: () => this.finish(answerId, question),
      });
  }

  private requestAnswer(question: string, history: string[]): Observable<StreamChunk> {
    const position = this.geolocation.position();
    return this.chatService.streamMessage(
      question,
      history,
      this.regionService.selectedRegion().name,
      position
        ? {
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: position.accuracy,
          }
        : undefined,
      this.geolocation.comuneName() ?? undefined,
    );
  }

  private fail(answerId: string, error: unknown): void {
    this.errorHandler.handleError(error);
    const content = error instanceof UserFacingError ? error.message : FAILURE_MESSAGE;
    this.update(answerId, (answer) => ({
      ...answer,
      content,
      isStreaming: false,
      isError: true,
    }));
    this.answering.set(false);
  }

  // The stream can close without any chunk having said that the answer is done.
  private finish(answerId: string, question: string): void {
    const answer = this.messageList().find((message) => message.id === answerId);
    if (!answer || hasNothingToShow(answer)) {
      this.fail(answerId, new UserFacingError(NO_ANSWER_MESSAGE));
      return;
    }
    const suggestions = followUpSuggestions(question, this.exploreService.prompts());
    this.update(answerId, (finished) => ({
      ...finished,
      isStreaming: false,
      suggestions: suggestions.length ? suggestions : undefined,
    }));
    this.completedSummary.set(announcementOf(answer.content, suggestions.length));
    this.answering.set(false);
  }

  private update(messageId: string, change: (message: ChatMessage) => ChatMessage): void {
    this.messageList.update((messages) =>
      messages.map((message) => (message.id === messageId ? change(message) : message)),
    );
  }
}
