import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../../../shared/icons';

/** Says that a part of the page could not be loaded, and offers to try again. */
@Component({
  selector: 'app-load-error',
  imports: [MatButton, LucideDynamicIcon],
  template: `
    <p role="alert">{{ message() }}</p>
    <button
      matButton="outlined"
      type="button"
      [attr.aria-label]="retryLabel()"
      (click)="retry.emit()"
    >
      <svg matButtonIcon [lucideIcon]="icons.rotateCcw" strokeWidth="2" aria-hidden="true"></svg>
      Riprova
    </button>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }

    p {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-medium);
    }

    svg {
      width: 1rem;
      height: 1rem;
      margin-inline-end: 8px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadErrorComponent {
  protected readonly icons = icons;

  /** What could not be loaded. */
  readonly message = input.required<string>();
  /** The button's full name, which tells it apart from other retries; it starts with "Riprova". */
  readonly retryLabel = input.required<string>();
  readonly retry = output<void>();
}
