import { MediaMatcher } from '@angular/cdk/layout';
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

// A touch screen answers no to this: focusing a field there opens the on-screen keyboard.
const FINE_POINTER_QUERY = '(pointer: fine)';
// Safari reports the Enter that ends an input method's composition with this code and
// `isComposing` already false.
const IME_KEY_CODE = 229;

/**
 * The chat composer: a pill holding a text field, which grows with its text up to a limit, and the
 * send button, which stops the answer instead while one is on its way. The field takes no more than
 * the longest question the API accepts, and says when that is reached. It keeps no text of its own.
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
          enterkeyhint="send"
          [maxLength]="maxLength"
          [value]="userInput()"
          (input)="onInputChange($event)"
          (keydown.enter)="onKeydown($any($event))"
        ></textarea>
      </label>
      <!-- One button for both: a second one taking its place would drop the keyboard focus. -->
      <button
        matIconButton
        class="composer-send"
        [type]="isLoading() ? 'button' : 'submit'"
        [attr.aria-label]="isLoading() ? 'Interrompi risposta' : 'Invia messaggio'"
        [disabled]="!isLoading() && !userInput().trim()"
        (click)="onButtonClick($event)"
      >
        <svg
          matButtonIcon
          [lucideIcon]="isLoading() ? icons.square : icons.arrowUp"
          strokeWidth="2"
          aria-hidden="true"
        ></svg>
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
  /** Set while an answer is on its way: nothing can be sent, and the button stops the answer. */
  readonly isLoading = input<boolean>(false);

  readonly send = output<string>();
  /** The user asked for the answer on its way to be given up. */
  readonly stop = output<void>();
  readonly inputChange = output<string>();

  private readonly inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');
  private readonly injector = inject(Injector);
  private readonly media = inject(MediaMatcher);

  protected onInputChange(event: Event): void {
    this.inputChange.emit((event.target as HTMLTextAreaElement).value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    // While an input method is composing, Enter accepts its suggestion.
    if (event.shiftKey || event.isComposing || event.keyCode === IME_KEY_CODE) return;
    event.preventDefault();
    this.onSend();
  }

  protected onButtonClick(event: MouseEvent): void {
    // The second click of the double click that sent a question must not stop its answer.
    if (!this.isLoading() || event.detail > 1) return;
    this.stop.emit();
    this.focusWithoutOnScreenKeyboard();
  }

  protected onSend(): void {
    // Read from the field: the bound input lags behind the typing until the next render.
    const field = this.inputEl()?.nativeElement;
    const text = field?.value.trim();
    if (!field || !text || this.isLoading()) return;
    this.send.emit(text);
    this.focusWithoutOnScreenKeyboard();
    // A draft typed and cleared within one render leaves the binding as it was, and the field full.
    afterNextRender(() => (field.value = this.userInput()), { injector: this.injector });
  }

  /**
   * Moves the keyboard focus to the text field, where there is a fine pointer. On a touch screen it
   * leaves the focus alone, since an on-screen keyboard would open over the answer.
   */
  focusWithoutOnScreenKeyboard(): void {
    if (!this.media.matchMedia(FINE_POINTER_QUERY).matches) return;
    this.inputEl()?.nativeElement.focus();
  }
}
