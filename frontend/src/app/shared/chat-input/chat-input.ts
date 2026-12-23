import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { QUESTION_MAX_LENGTH } from '../../models/chat.model';
import { icons } from '../icons';

/**
 * The chat composer: a pill holding a text field, which grows with its text up to a limit, and the
 * send button. The field takes no more than the longest question the API accepts, and says when
 * that is reached. It keeps no text of its own.
 */
@Component({
  selector: 'app-chat-input',
  imports: [CdkTextareaAutosize, MatIconButton, LucideDynamicIcon],
  template: `
    <form aria-label="Invia un messaggio" (submit)="$event.preventDefault(); onSend()">
      <!-- A label, so that a tap anywhere in the height of the pill reaches the field. -->
      <label class="composer-field">
        <textarea
          #inputEl
          cdkTextareaAutosize
          aria-label="Messaggio"
          aria-describedby="chat-input-limit"
          placeholder="Chiedimi qualsiasi cosa sull'Italia"
          [maxLength]="maxLength"
          [value]="userInput()"
          [disabled]="isLoading()"
          (input)="onInputChange($event)"
          (keydown.enter)="onKeydown($any($event))"
        ></textarea>
      </label>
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
    <!-- The region stays in the page: a screen reader may not read one that arrives with its words. -->
    <div id="chat-input-limit" aria-live="polite">
      @if (userInput().length >= maxLength) {
        <p class="limit-hint">Massimo {{ maxLength }} caratteri</p>
      }
    </div>
  `,
  styleUrl: './chat-input.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatInputComponent {
  protected readonly icons = icons;
  protected readonly maxLength = QUESTION_MAX_LENGTH;
  readonly userInput = input<string>('');
  readonly isLoading = input<boolean>(false);

  readonly send = output<string>();
  readonly inputChange = output<string>();

  private readonly inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');
  private readonly injector = inject(Injector);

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
    // Read from the field: the bound input lags behind the typing until the next render.
    const field = this.inputEl()?.nativeElement;
    const text = field?.value.trim();
    if (!field || !text || this.isLoading()) return;
    this.send.emit(text);
    // A draft typed and cleared within one render leaves the binding as it was, and the field full.
    afterNextRender(() => (field.value = this.userInput()), { injector: this.injector });
  }

  /** Moves the keyboard focus to the text field. */
  focus(): void {
    this.inputEl()?.nativeElement.focus();
  }
}
