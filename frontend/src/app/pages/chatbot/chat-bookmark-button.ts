import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { RichContent } from '../../models/chat.model';
import { icons } from '../../shared/icons';
import { BookmarkKind, ChatBookmarksService } from './chat-bookmarks.service';

/** Saves one thing of an answer, or removes it, and shows which of the two it will do. */
@Component({
  selector: 'app-chat-bookmark-button',
  imports: [MatIconButton, LucideDynamicIcon],
  template: `
    <button
      matIconButton
      type="button"
      class="bookmark-btn"
      [class.is-saved]="saved()"
      [attr.aria-label]="label()"
      [disabled]="!ready()"
      disabledInteractive
      (click)="toggle($event)"
    >
      <svg matButtonIcon [lucideIcon]="icons.bookmark" aria-hidden="true"></svg>
    </button>
  `,
  styleUrl: './chat-bookmark-button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBookmarkButtonComponent {
  private readonly bookmarks = inject(ChatBookmarksService);
  protected readonly icons = icons;

  readonly kind = input.required<BookmarkKind>();
  readonly name = input.required<string>();
  readonly url = input.required<string>();
  readonly richContent = input<RichContent>();

  protected readonly ready = this.bookmarks.ready;
  protected readonly saved = computed(() => this.bookmarks.isSaved(this.name()));
  protected readonly label = computed(() =>
    this.saved() ? `Rimuovi ${this.name()} dai salvati` : `Salva ${this.name()}`,
  );

  protected toggle(event: Event): void {
    // A press before then still reaches the bookmarks, which load the saved places again with it.
    if (this.ready()) this.pop(event.currentTarget as HTMLElement);
    this.bookmarks.toggle({
      kind: this.kind(),
      name: this.name(),
      url: this.url(),
      richContent: this.richContent(),
    });
  }

  private pop(button: HTMLElement): void {
    button.classList.remove('bookmark-pop');
    // Reading the layout makes the browser apply the removal, so that the animation starts over.
    void button.offsetWidth;
    button.classList.add('bookmark-pop');
  }
}
