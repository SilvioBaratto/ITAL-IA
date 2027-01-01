import { Component, signal, inject, ChangeDetectionStrategy, ErrorHandler } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { BUTTON_SPINNER_DIAMETER } from '../../shared/utils/button-spinner';
import { isAuthErrorReturn, rememberReturnPath } from '../return-path';

const START_FAILURE_MESSAGE = 'Accesso con Google non riuscito. Riprova';
// Fixed wording: what Google or Supabase report is English and technical.
const INCOMPLETE_SIGN_IN_MESSAGE = 'Accesso con Google non completato. Riprova';

@Component({
  selector: 'app-login',
  imports: [MatButton, MatProgressSpinner],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:pageshow)': 'onPageShow($event)' },
})
/** The sign-in screen; Google is the only way in that it offers. */
export class LoginComponent {
  protected readonly spinnerDiameter = BUTTON_SPINNER_DIAMETER;
  private readonly authService = inject(AuthService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly returnUrl = inject(ActivatedRoute).snapshot.queryParamMap.get('returnUrl') ?? '';

  isLoading = signal(false);
  errorMessage = signal(isAuthErrorReturn(this.returnUrl) ? INCOMPLETE_SIGN_IN_MESSAGE : '');

  /**
   * Starts the Google sign-in, which leaves the app. Calls made while one is starting are ignored,
   * and a failure to start is reported on screen.
   */
  async onGoogleLogin(): Promise<void> {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.errorMessage.set('');
    rememberReturnPath(this.returnUrl, (error) => this.errorHandler.handleError(error));
    try {
      await this.authService.loginWithGoogle();
    } catch (error) {
      this.errorHandler.handleError(error);
      this.errorMessage.set(START_FAILURE_MESSAGE);
      this.isLoading.set(false);
    }
  }

  // The browser's Back button on Google's page can restore this one as it was left, still busy.
  protected onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) this.isLoading.set(false);
  }
}
