import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';

/**
 * The chat composer: a pill holding a text field, which grows with its text up to a limit, and the
 * send button. It keeps no text of its own.
 */
@Component({
  selector: 'app-chat-input',
  imports: [CdkTextareaAutosize, MatIconButton, LucideDynamicIcon],
  template: `
    <form aria-label="Invia un messaggio" (submit)="$event.preventDefault(); onSend()">
      <textarea
        #inputEl
        cdkTextareaAutosize
        aria-label="Messaggio"
        placeholder="Chiedimi qualsiasi cosa sull'Italia"
        [value]="userInput()"
        [disabled]="isLoading()"
        (input)="onInputChange($event)"
        (keydown.enter)="onKeydown($any($event))"
      ></textarea>
      <button
        matIconButton
        type="submit"
        class="composer-send"
        aria-label="Invia messaggio"
        [disabled]="isLoading() || !userInput().trim()"
      >
        <svg matButtonIcon [lucideIcon]="icons.arrowUp" strokeWidth="2" aria-hidden="true"></svg>
      </button>
    </form>
  `,
  styleUrl: './chat-input.scss',
  // The document is declared English, and the composer is Italian.
  host: { lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatInputComponent {
  protected readonly icons = icons;
  readonly userInput = input<string>('');
  readonly isLoading = input<boolean>(false);

  readonly send = output<string>();
  readonly inputChange = output<string>();

  private readonly inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');

  protected onInputChange(event: Event): void {
    this.inputChange.emit((event.target as HTMLTextAreaElement).value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    // While an input method is composing, Enter accepts its suggestion.
    if (event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.onSend();
  }

  protected onSend(): void {
    const text = this.userInput().trim();
    if (!text || this.isLoading()) return;
    this.send.emit(text);
  }

  /** Moves the keyboard focus to the text field. */
  focus(): void {
    this.inputEl()?.nativeElement.focus();
  }
}
