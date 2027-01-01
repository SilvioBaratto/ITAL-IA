import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { ToastData, ToastSnackbarComponent } from '../shared/toast/toast-snackbar';

/** `timed` notices close by themselves; `until-closed` ones wait for the user. */
export type ToastPersistence = 'timed' | 'until-closed';

const TIMED_NOTICE_MS = 5000;
/** The snack bar's value for "no time limit". */
const NO_TIME_LIMIT = 0;
const UNDO_LABEL = 'Annulla';
const RETRY_LABEL = 'Riprova';

/** An "Annulla" or "Riprova" still on offer, with the message it was first shown under. */
interface PendingOffer {
  message: string;
  actionLabel: string;
  action: () => void;
}

/** The app's notices, one at a time, on Material's snack bar. */
@Injectable({
  providedIn: 'root',
})
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly announcer = inject(LiveAnnouncer);
  private pending: PendingOffer | null = null;

  /**
   * Shows a notice, replacing the one on screen along with what it offered.
   *
   * @param message - shown and announced to screen readers
   * @param undoAction - offered as "Annulla" and run at most once
   * @param persistence - `until-closed` suits an undo that is the only way back
   */
  show(message: string, undoAction?: () => void, persistence: ToastPersistence = 'timed'): void {
    const offer = undoAction ? { message, actionLabel: UNDO_LABEL, action: undoAction } : null;
    this.open(message, persistence, offer);
  }

  /**
   * Confirms that something the user asked for is done, in a timed notice. A notice still offering
   * an action is left on screen, since replacing it would take the offer away; the message is then
   * only read out.
   *
   * @param message - what was done
   */
  confirm(message: string): void {
    if (this.pending) {
      void this.announcer.announce(message);
      return;
    }
    this.show(message);
  }

  /**
   * Reports a failure in a notice that stays until closed. It replaces the notice on screen, but not
   * at the price of what that offered: the offer stays, its own message following the failure.
   *
   * @param message - what went wrong, as one sentence without its final period
   * @param voidedUndo - the undo of a notice the failure has made untrue, which is dropped with it
   * @param retry - offered as "Riprova" when it is the only way back; an offer still open then returns
   *   once the retry has been asked for
   */
  showFailure(message: string, voidedUndo?: () => void, retry?: () => void): void {
    const kept = this.pending?.action === voidedUndo ? null : this.pending;
    if (retry) {
      this.open(message, 'until-closed', this.retryOffer(message, retry, kept));
      return;
    }
    this.open(
      kept ? `${message}. ${kept.message}.` : message,
      'until-closed',
      // A copy, so that the bar being replaced does not take the offer with it as it leaves.
      kept && { ...kept },
    );
  }

  /** Closes the notice on screen, if there is one, without running its action. */
  dismiss(): void {
    this.snackBar.dismiss();
  }

  // A notice has room for one action, so the offer it displaces is shown again after the retry.
  private retryOffer(message: string, retry: () => void, kept: PendingOffer | null): PendingOffer {
    const action = kept
      ? () => {
          this.open(kept.message, 'until-closed', { ...kept });
          retry();
        }
      : retry;
    return { message, actionLabel: RETRY_LABEL, action };
  }

  private open(message: string, persistence: ToastPersistence, offer: PendingOffer | null): void {
    this.pending = offer;
    this.snackBar
      .openFromComponent<ToastSnackbarComponent, ToastData>(ToastSnackbarComponent, {
        data: { message, actionLabel: offer?.actionLabel, action: offer?.action },
        duration: persistence === 'timed' ? TIMED_NOTICE_MS : NO_TIME_LIMIT,
        panelClass: 'app-toast',
      })
      .afterDismissed()
      .subscribe(() => {
        // A replaced bar finishes leaving after its successor has made its own offer.
        if (this.pending === offer) this.pending = null;
      });
  }
}
