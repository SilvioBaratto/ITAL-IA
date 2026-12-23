import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../../shared/icons';

/** An answer that did not arrive: what went wrong, and a way to ask again. */
@Component({
  selector: 'app-chat-error',
  imports: [MatButton, LucideDynamicIcon],
  template: `
    <div class="bubble" role="alert" aria-live="assertive">
      <div class="reason">
        <svg [lucideIcon]="icons.circleAlert" aria-hidden="true"></svg>
        <span>{{ message() }}</span>
      </div>
      <div class="actions">
        <button
          matButton="outlined"
          type="button"
          aria-label="Riprova ad inviare il messaggio"
          [disabled]="disabled()"
          (click)="retry.emit()"
        >
          <svg matButtonIcon [lucideIcon]="icons.rotateCcw" aria-hidden="true"></svg>
          Riprova
        </button>
      </div>
    </div>
  `,
  styleUrl: './chat-error.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatErrorComponent {
  protected readonly icons = icons;

  readonly message = input.required<string>();
  /** Set while another question is being answered. */
  readonly disabled = input(false);
  readonly retry = output<void>();
}
