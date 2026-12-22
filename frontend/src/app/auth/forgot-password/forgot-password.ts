import { Component, signal, inject, ChangeDetectionStrategy } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { AuthService } from '../../services/auth.service';
import { icons } from '../../shared/icons';
import { BUTTON_SPINNER_DIAMETER } from '../../shared/utils/button-spinner';

@Component({
  selector: 'app-forgot-password',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LucideDynamicIcon,
    MatButton,
    MatCard,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    MatProgressSpinner,
  ],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** Asks for the account's address and emails it a link to set a new password. */
export class ForgotPasswordComponent {
  protected readonly icons = icons;
  protected readonly spinnerDiameter = BUTTON_SPINNER_DIAMETER;
  private readonly authService = inject(AuthService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly fb = inject(FormBuilder);

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  isLoading = signal(false);
  errorMessage = signal('');
  /** Set once the link is on its way; it replaces the form. */
  confirmation = signal('');

  /**
   * Requests the reset link and replaces the form with the confirmation, or shows why it was
   * refused. Does nothing while the address is invalid or a request is already running.
   */
  async onSubmit(): Promise<void> {
    if (this.isLoading() || this.form.invalid) return;

    this.isLoading.set(true);
    this.errorMessage.set('');

    const { email } = this.form.getRawValue();
    const result = await this.authService.forgotPassword(email.trim());

    this.isLoading.set(false);

    if (result.success) {
      this.confirmation.set(result.message);
      // The form that held focus is gone, so nothing else would read the outcome out.
      this.announcer.announce(result.message);
    } else {
      this.errorMessage.set(result.message);
    }
  }
}
