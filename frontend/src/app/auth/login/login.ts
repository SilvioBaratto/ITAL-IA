import { Component, signal, inject, ChangeDetectionStrategy } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { AuthService } from '../../services/auth.service';
import { BUTTON_SPINNER_DIAMETER } from '../../shared/utils/button-spinner';

@Component({
  selector: 'app-login',
  imports: [MatButton, MatProgressSpinner],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** The sign-in screen; Google is the only way in that it offers. */
export class LoginComponent {
  protected readonly spinnerDiameter = BUTTON_SPINNER_DIAMETER;
  private readonly authService = inject(AuthService);

  isLoading = signal(false);
  errorMessage = signal('');

  /**
   * Starts the Google sign-in, which leaves the app. Calls made while one is starting are ignored,
   * and a failure to start is reported on screen.
   */
  async onGoogleLogin(): Promise<void> {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.loginWithGoogle();
    } catch {
      this.errorMessage.set('Accesso con Google non riuscito. Riprova');
      this.isLoading.set(false);
    }
  }
}
