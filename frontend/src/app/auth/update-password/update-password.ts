import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { AuthService } from '../../services/auth.service';
import { isAuthErrorReturn } from '../return-path';
import { icons } from '../../shared/icons';
import { BUTTON_SPINNER_DIAMETER } from '../../shared/utils/button-spinner';
import { PageSpinnerComponent } from '../../shared/utils/page-spinner';

const MINIMUM_PASSWORD_LENGTH = 6;
// Long enough to read the confirmation before the screen changes.
const REDIRECT_DELAY_MS = 2000;

/** What the card shows: the form, or why there is none. */
type Stage = 'preparing' | 'link-refused' | 'no-session' | 'form' | 'updated';

@Component({
  selector: 'app-update-password',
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
    PageSpinnerComponent,
  ],
  templateUrl: './update-password.html',
  styleUrl: './update-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** Sets a new password for a user who is signed in or arrived from a recovery link. */
export class UpdatePasswordComponent {
  protected readonly icons = icons;
  protected readonly minimumPasswordLength = MINIMUM_PASSWORD_LENGTH;
  protected readonly spinnerDiameter = BUTTON_SPINNER_DIAMETER;
  protected readonly authService = inject(AuthService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  // Supabase reports an expired or used link in the address, and leaves any other session in place.
  private readonly isLinkRefused = isAuthErrorReturn(this.router.url);

  form = this.fb.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(MINIMUM_PASSWORD_LENGTH)]],
    confirmPassword: ['', Validators.required],
  });

  isLoading = signal(false);
  errorMessage = signal('');
  /** Set once the password is changed; it replaces the form. */
  confirmation = signal('');

  protected readonly accountEmail = computed(() => this.authService.currentUser()?.email ?? '');

  protected readonly stage = computed<Stage>(() => {
    if (this.confirmation()) return 'updated';
    if (!this.authService.isInitialized()) return 'preparing';
    if (this.isLinkRefused) return 'link-refused';
    return this.authService.isAuthenticated() ? 'form' : 'no-session';
  });

  constructor() {
    // A mismatch is shown on the confirmation field, but correcting either field resolves it.
    this.form.controls.password.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.confirmPassword.updateValueAndValidity());
  }

  /**
   * Changes the password, confirms it and then leaves for the home page. A mismatch is shown on the
   * confirmation field and a refusal above the button. Does nothing while the form is invalid or a
   * request is already running, and stays where it is when the screen was left in the meantime.
   */
  async onSubmit(): Promise<void> {
    if (this.isLoading() || this.form.invalid) return;

    const { password, confirmPassword } = this.form.getRawValue();
    this.errorMessage.set('');

    if (password !== confirmPassword) {
      this.form.controls.confirmPassword.setErrors({ mismatch: true });
      return;
    }

    this.isLoading.set(true);

    const result = await this.authService.updatePassword(password);

    if (this.destroyRef.destroyed) return;
    this.isLoading.set(false);

    if (result.success) {
      this.confirmation.set(result.message);
      // The form that held focus is gone, so nothing else would read the outcome out.
      this.announcer.announce(result.message);
      const timer = setTimeout(
        () => this.router.navigate(['/'], { replaceUrl: true }),
        REDIRECT_DELAY_MS,
      );
      this.destroyRef.onDestroy(() => clearTimeout(timer));
    } else {
      this.errorMessage.set(result.message);
    }
  }
}
