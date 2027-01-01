import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, inject } from '@angular/core';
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
import { contentFocusTarget, MAIN_CONTENT_ID } from '../layout/content-focus-target';

/** What a notice says and, when something can be done about it, what that is. */
export interface ToastData {
  message: string;
  /** What the button that runs `action` reads. */
  actionLabel?: string;
  /** Without it the notice offers only to be closed. */
  action?: () => void;
}

/** Content of the app's snack bar: the message, its action if any and a close button. */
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
      @if (data.action) {
        <button matButton matSnackBarAction type="button" (click)="runAction()">
          {{ data.actionLabel }}
        </button>
      }
      <button matIconButton type="button" aria-label="Chiudi notifica" (click)="close()">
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
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(focusin)': 'rememberOrigin($event)' },
})
export class ToastSnackbarComponent {
  protected readonly icons = icons;
  protected readonly data = inject<ToastData>(MAT_SNACK_BAR_DATA);
  private readonly snackBar = inject<MatSnackBarRef<ToastSnackbarComponent>>(MatSnackBarRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  /** Where focus was before it came into the notice. */
  private origin: HTMLElement | null = null;

  constructor() {
    // Listening here rather than acting on click: the action stream ends after its first value, so a
    // second click while the bar is leaving cannot run the action twice.
    this.snackBar.onAction().subscribe(() => this.data.action?.());
  }

  protected rememberOrigin({ relatedTarget }: FocusEvent): void {
    if (relatedTarget instanceof HTMLElement && !this.host.contains(relatedTarget)) {
      this.origin = relatedTarget;
    }
  }

  protected runAction(): void {
    this.returnFocus();
    this.snackBar.dismissWithAction();
  }

  protected close(): void {
    this.returnFocus();
    this.snackBar.dismiss();
  }

  // The bar leaves the page, and Material would let the focus inside it fall to `<body>`.
  private returnFocus(): void {
    if (!this.host.contains(this.document.activeElement)) return;
    if (this.origin?.isConnected) {
      this.origin.focus();
      return;
    }
    const main = this.document.getElementById(MAIN_CONTENT_ID);
    if (main) contentFocusTarget(main).focus();
  }
}
