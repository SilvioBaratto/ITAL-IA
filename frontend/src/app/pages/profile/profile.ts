import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ErrorHandler,
  inject,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { LucideDynamicIcon } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AccountService } from '../../services/account.service';
import { AuthService } from '../../services/auth.service';
import { SavedItemsService } from '../../services/saved-items.service';
import {
  CONFIRM_DIALOG_CONFIG,
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/confirm-dialog/confirm-dialog';
import { icons } from '../../shared/icons';
import { NavigationControlsService } from '../../shared/navigation/navigation-controls.service';
import { BUTTON_SPINNER_DIAMETER } from '../../shared/utils/button-spinner';

const DELETE_CONFIRMATION: ConfirmDialogData = {
  title: "Eliminare l'account?",
  message:
    'Sei sicuro? Questa azione è irreversibile e cancellerà il tuo account e gli elementi salvati.',
  confirmLabel: 'Elimina account',
};
const DELETE_FAILURE_MESSAGE = "Impossibile eliminare l'account";

/** The signed-in user's account: its details, signing out and deleting it. */
@Component({
  selector: 'app-profile-page',
  imports: [LucideDynamicIcon, MatButton, MatCard, MatProgressSpinner],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePageComponent {
  protected readonly icons = icons;
  protected readonly spinnerDiameter = BUTTON_SPINNER_DIAMETER;
  protected readonly controls = inject(NavigationControlsService);
  private readonly authService = inject(AuthService);
  private readonly savedItemsService = inject(SavedItemsService);
  private readonly accountService = inject(AccountService);
  private readonly dialog = inject(MatDialog);
  private readonly errorHandler = inject(ErrorHandler);

  /** How many places the account has saved, across all regions, or why that cannot be said. */
  protected readonly savedCount = computed(() => {
    if (this.savedItemsService.error()) return 'Non disponibile';
    return this.savedItemsService.loaded() ? this.savedItemsService.total() : '…';
  });

  protected readonly email = computed(() => this.authService.currentUser()?.email ?? '');

  protected readonly memberSince = computed(() => {
    const createdAt = this.authService.currentUser()?.created_at;
    if (!createdAt) return '';
    return new Date(createdAt).toLocaleDateString('it-IT', {
      month: 'long',
      year: 'numeric',
    });
  });

  protected readonly provider = computed(() => {
    const metadata = this.authService.currentUser()?.app_metadata;
    const providers = metadata?.['providers'] as string[] | undefined;
    // An account made with email that later signed in with Google lists both.
    return providers?.includes('google') ? 'google' : 'email';
  });

  protected readonly isDeleting = signal(false);
  protected readonly deleteError = signal('');
  private awaitingConfirmation = false;

  protected confirmDelete(): void {
    // The button can be pressed again before the dialog has taken the focus from it, and while
    // busy: it is `disabledInteractive`, which on a `<button>` still delivers clicks.
    if (this.awaitingConfirmation || this.isDeleting()) return;

    this.awaitingConfirmation = true;
    this.deleteError.set('');
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        ...CONFIRM_DIALOG_CONFIG,
        data: DELETE_CONFIRMATION,
      })
      .afterClosed()
      .subscribe((confirmed) => {
        this.awaitingConfirmation = false;
        if (confirmed) void this.deleteAccount();
      });
  }

  private async deleteAccount(): Promise<void> {
    this.isDeleting.set(true);

    try {
      await firstValueFrom(this.accountService.deleteAccount());
    } catch (error: unknown) {
      this.errorHandler.handleError(error);
      this.isDeleting.set(false);
      // Not the server's message, which is English and technical.
      this.deleteError.set(DELETE_FAILURE_MESSAGE);
      // The server may have deleted the saved places before it failed.
      this.savedItemsService.reload();
      return;
    }

    // The account is gone by now, so leaving must not depend on the session ending cleanly.
    await this.controls.signOut();
  }
}
