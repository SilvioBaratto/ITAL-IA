import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogConfig,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';

const MAX_WIDTH = '400px';
// Without it a phone gives the dialog its whole width: `maxWidth` replaces Material's own `80vw`.
const WIDTH_WITH_SCREEN_MARGIN = 'calc(100vw - 32px)';
const MESSAGE_ID = 'confirm-dialog-message';

/** What the confirm dialog asks. */
export interface ConfirmDialogData {
  title: string;
  /** What goes ahead if the user confirms, and why it deserves a second thought. */
  message: string;
  /** Label of the button that goes ahead; it names the action. */
  confirmLabel: string;
}

/**
 * How to open the dialog, to be spread next to its `data`: screen readers then meet it as an alert
 * and read the message along with the title.
 */
export const CONFIRM_DIALOG_CONFIG = {
  role: 'alertdialog',
  width: WIDTH_WITH_SCREEN_MARGIN,
  maxWidth: MAX_WIDTH,
  ariaDescribedBy: MESSAGE_ID,
} satisfies MatDialogConfig;

/**
 * Asks before an action that cannot be undone. It closes with `true` from the confirm button and
 * `false` from "Annulla"; Escape and the backdrop close it with no result.
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content [id]="messageId">{{ data.message }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <!-- First, so that the dialog's initial focus lands on the harmless choice. -->
      <button matButton type="button" [mat-dialog-close]="false">Annulla</button>
      <button matButton="filled" type="button" class="confirm-button" [mat-dialog-close]="true">
        {{ data.confirmLabel }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .confirm-button {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
  // The document is declared English, and the dialog opens outside the page that says otherwise.
  host: { lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  protected readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  protected readonly messageId = MESSAGE_ID;
}
