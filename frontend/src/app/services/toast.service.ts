import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { ToastData, ToastSnackbarComponent } from '../shared/toast/toast-snackbar';

/** `timed` notices close by themselves; `until-closed` ones wait for the user. */
export type ToastPersistence = 'timed' | 'until-closed';

const TIMED_NOTICE_MS = 5000;
/** The snack bar's value for "no time limit". */
const NO_TIME_LIMIT = 0;

/** An "Annulla" still on offer, with the message it was first shown under. */
interface PendingUndo {
  message: string;
  undoAction: () => void;
}

/** The app's notices, one at a time, on Material's snack bar. */
@Injectable({
  providedIn: 'root',
})
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private pendingUndo: PendingUndo | null = null;

  /**
   * Shows a notice, replacing the one on screen along with its undo.
   *
   * @param message - shown and announced to screen readers
   * @param undoAction - offered as "Annulla" and run at most once
   * @param persistence - `until-closed` suits an undo that is the only way back
   */
  show(message: string, undoAction?: () => void, persistence: ToastPersistence = 'timed'): void {
    this.open(message, persistence, undoAction ? { message, undoAction } : null);
  }

  /**
   * Reports a failure in a notice that stays until closed. It replaces the notice on screen, but not
   * at the price of its "Annulla": that stays on offer, its own message following the failure.
   *
   * @param message - what went wrong, as one sentence without its final period
   * @param voidedUndo - the undo of a notice the failure has made untrue, which is dropped with it
   */
  showFailure(message: string, voidedUndo?: () => void): void {
    const kept = this.pendingUndo?.undoAction === voidedUndo ? null : this.pendingUndo;
    this.open(
      kept ? `${message}. ${kept.message}.` : message,
      'until-closed',
      // A copy, so that the bar being replaced does not take the offer with it as it leaves.
      kept && { ...kept },
    );
  }

  /** Closes the notice on screen, if there is one, without running its undo. */
  dismiss(): void {
    this.snackBar.dismiss();
  }

  private open(message: string, persistence: ToastPersistence, undo: PendingUndo | null): void {
    this.pendingUndo = undo;
    this.snackBar
      .openFromComponent<ToastSnackbarComponent, ToastData>(ToastSnackbarComponent, {
        data: { message, undoAction: undo?.undoAction },
        duration: persistence === 'timed' ? TIMED_NOTICE_MS : NO_TIME_LIMIT,
        panelClass: 'app-toast',
      })
      .afterDismissed()
      .subscribe(() => {
        // A replaced bar finishes leaving after its successor has made its own offer.
        if (this.pendingUndo === undo) this.pendingUndo = null;
      });
  }
}
