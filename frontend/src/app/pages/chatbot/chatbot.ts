import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';

import { ChatActionsService } from '../../services/chat-actions.service';
import { ExploreService } from '../../services/explore.service';
import { RegionService } from '../../services/region.service';
import { SavedItemsService } from '../../services/saved-items.service';
import { ChatInputComponent } from '../../shared/chat-input/chat-input';
import { NoticeClearanceDirective } from '../../shared/toast/notice-clearance.directive';
import { ChatAnswerComponent } from './chat-answer';
import { ChatContextChipsComponent } from './chat-context-chips';
import { ChatConversationService } from './chat-conversation.service';
import { ChatEmptyStateComponent } from './chat-empty-state';
import { ChatErrorComponent } from './chat-error';
import { hasNothingToShow } from './chat-messages';
import { FollowNewestDirective } from './follow-newest.directive';

/** The chat: the conversation about the selected region, and the composer under it. */
@Component({
  selector: 'app-chatbot',
  imports: [
    MatButton,
    ChatAnswerComponent,
    ChatContextChipsComponent,
    ChatEmptyStateComponent,
    ChatErrorComponent,
    ChatInputComponent,
    FollowNewestDirective,
    NoticeClearanceDirective,
  ],
  templateUrl: './chatbot.html',
  styleUrl: './chatbot.scss',
  providers: [ChatConversationService],
  host: { class: 'animate-fade-in-up' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatbotComponent {
  private readonly regionService = inject(RegionService);
  private readonly exploreService = inject(ExploreService);
  protected readonly conversation = inject(ChatConversationService);
  protected readonly draft = inject(ChatActionsService).draft;

  protected readonly region = this.regionService.selectedRegion;
  protected readonly hasKb = this.regionService.selectedRegionHasKB;
  protected readonly prompts = this.exploreService.prompts;
  protected readonly promptsLoading = this.exploreService.loading;
  protected readonly promptsFailed = this.exploreService.error;
  protected readonly hasNothingToShow = hasNothingToShow;

  private readonly composer = viewChild<ChatInputComponent>('composer');

  constructor() {
    // It loads on creation, which would otherwise wait for the first bookmark button: that button
    // would show its thing as unsaved until the load returned.
    inject(SavedItemsService);
  }

  // The button that was pressed to ask goes away with this, and would take the focus with it.
  protected askSuggested(question: string): void {
    this.conversation.send(question);
    this.composer()?.focusWithoutOnScreenKeyboard();
  }

  protected retryAnswer(failedAnswerId: string): void {
    this.conversation.retry(failedAnswerId);
    this.composer()?.focusWithoutOnScreenKeyboard();
  }

  protected retryPrompts(): void {
    this.exploreService.retry();
  }
}
