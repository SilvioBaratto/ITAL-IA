import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_SNACK_BAR_DATA,
  MatSnackBarAction,
  MatSnackBarActions,
  MatSnackBarLabel,
  MatSnackBarRef,
} from '@angular/material/snack-bar';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';

/** What a notice says and, when it reports something reversible, how to reverse it. */
export interface ToastData {
  message: string;
  /** Without it the notice offers no "Annulla". */
  undoAction?: () => void;
}

/** Content of the app's snack bar: the message, "Annulla" and a close button. */
@Component({
  selector: 'app-toast-snackbar',
  imports: [
    MatButton,
    MatIconButton,
    MatSnackBarAction,
    MatSnackBarActions,
    MatSnackBarLabel,
    LucideDynamicIcon,
  ],
  template: `
    <span matSnackBarLabel>{{ data.message }}</span>
    <span matSnackBarActions>
      @if (data.undoAction) {
        <button matButton matSnackBarAction type="button" (click)="snackBar.dismissWithAction()">
          Annulla
        </button>
      }
      <button matIconButton type="button" aria-label="Chiudi notifica" (click)="snackBar.dismiss()">
        <svg matButtonIcon [lucideIcon]="icons.x" strokeWidth="2" aria-hidden="true"></svg>
      </button>
    </span>
  `,
  // The bar is drawn on the inverse surface, where the default icon and focus colours vanish.
  styles: `
    :host {
      display: flex;
      align-items: center;
      --mat-icon-button-icon-color: var(--mat-sys-inverse-on-surface);
      --mat-icon-button-state-layer-color: var(--mat-sys-inverse-on-surface);
      --mat-icon-button-icon-size: 1.25rem;
      --mat-focus-indicator-border-color: var(--mat-sys-inverse-primary);
    }

    button:focus-visible {
      outline-color: var(--mat-sys-inverse-primary);
    }
  `,
  // The document is declared English, and the notices are Italian.
  host: { lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastSnackbarComponent {
  protected readonly icons = icons;
  protected readonly data = inject<ToastData>(MAT_SNACK_BAR_DATA);
  protected readonly snackBar = inject<MatSnackBarRef<ToastSnackbarComponent>>(MatSnackBarRef);

  constructor() {
    // Listening here rather than undoing on click: the action stream ends after its first value, so
    // a second click while the bar is leaving cannot undo twice.
    this.snackBar.onAction().subscribe(() => this.data.undoAction?.());
  }
}
