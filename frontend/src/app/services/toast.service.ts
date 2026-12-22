import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { ToastData, ToastSnackbarComponent } from '../shared/toast/toast-snackbar';

/** `timed` notices close by themselves; `until-closed` ones wait for the user. */
export type ToastPersistence = 'timed' | 'until-closed';

const TIMED_NOTICE_MS = 5000;
/** The snack bar's value for "no time limit". */
const NO_TIME_LIMIT = 0;

/** The app's notices, one at a time, on Material's snack bar. */
@Injectable({
  providedIn: 'root',
})
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);

  /**
   * Shows a notice, replacing the one on screen along with its undo.
   *
   * @param message - shown and announced to screen readers
   * @param undoAction - offered as "Annulla" and run at most once
   * @param persistence - `until-closed` suits an undo that is the only way back
   */
  show(message: string, undoAction?: () => void, persistence: ToastPersistence = 'timed'): void {
    this.snackBar.openFromComponent<ToastSnackbarComponent, ToastData>(ToastSnackbarComponent, {
      data: { message, undoAction },
      duration: persistence === 'timed' ? TIMED_NOTICE_MS : NO_TIME_LIMIT,
      announcementMessage: message,
      panelClass: 'app-toast',
    });
  }

  /** Closes the notice on screen, if there is one, without running its undo. */
  dismiss(): void {
    this.snackBar.dismiss();
  }
}
