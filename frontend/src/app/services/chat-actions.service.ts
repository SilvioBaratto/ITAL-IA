import { Injectable, signal } from '@angular/core';

/** What the rest of the app can ask of the chat, whether or not the chat page is open. */
@Injectable({ providedIn: 'root' })
export class ChatActionsService {
  /** The composer's text, kept here so that it survives leaving the chat. */
  readonly draft = signal('');

  private readonly newChatCount = signal(0);
  /** Grows by one with every request for a new chat, so that a repeated request is noticed. */
  readonly newChatRequests = this.newChatCount.asReadonly();

  /** Asks the chat to drop its conversation and start again. The draft is left as it is. */
  requestNewChat(): void {
    this.newChatCount.update((count) => count + 1);
  }
}
