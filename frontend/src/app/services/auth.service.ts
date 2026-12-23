import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { AuthError, createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { toItalianAuthError } from '../auth/auth-error';

export const SUPABASE_CLIENT = new InjectionToken<SupabaseClient>('SupabaseClient', {
  providedIn: 'root',
  factory: () => createClient(environment.supabaseUrl, environment.supabasePublishableKey),
});

/** The outcome of an account operation, worded for the user. */
export interface AuthResult {
  success: boolean;
  message: string;
}

function toAuthResult(error: AuthError | null, successMessage: string): AuthResult {
  return error
    ? { success: false, message: toItalianAuthError(error.message) }
    : { success: true, message: successMessage };
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly supabase = inject(SUPABASE_CLIENT);
  private initPromise: Promise<void>;
  private cachedAccessToken: string | null = null;

  isAuthenticated = signal(false);
  isInitialized = signal(false);
  currentUser = signal<User | null>(null);
  isPasswordRecovery = signal(false);

  constructor() {
    this.initPromise = this.supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        this.isAuthenticated.set(!!session);
        this.currentUser.set(session?.user ?? null);
        this.cachedAccessToken = session?.access_token ?? null;
      })
      .catch(() => {
        this.isAuthenticated.set(false);
        this.currentUser.set(null);
        this.cachedAccessToken = null;
      })
      .finally(() => {
        this.isInitialized.set(true);
      });

    this.supabase.auth.onAuthStateChange((event, session) => {
      this.isAuthenticated.set(!!session);
      this.currentUser.set(session?.user ?? null);
      this.cachedAccessToken = session?.access_token ?? null;

      if (event === 'PASSWORD_RECOVERY') {
        this.isPasswordRecovery.set(true);
      }
    });
  }

  waitUntilInitialized(): Promise<void> {
    return this.initPromise;
  }

  /**
   * Signs in with an account's email and password. No screen offers this.
   *
   * @param email - the account's address
   * @param password - its password
   * @returns whether it succeeded, with an Italian message that can be shown to the user
   */
  async login(email: string, password: string): Promise<AuthResult> {
    const { error } = await this.supabase.auth.signInWithPassword({ email, password });
    return toAuthResult(error, 'Accesso effettuato');
  }

  /**
   * Creates an account with an email and password. No screen offers this.
   *
   * @param email - the address of the new account
   * @param password - the password to set
   * @returns whether it succeeded, with an Italian message that can be shown to the user
   */
  async signup(email: string, password: string): Promise<AuthResult> {
    const { error } = await this.supabase.auth.signUp({ email, password });
    return toAuthResult(error, 'Controlla la posta per confermare il tuo account');
  }

  /**
   * Emails a link that opens the update-password screen.
   *
   * @param email - the address of the account to recover
   * @returns whether it succeeded, with an Italian message that can be shown to the user
   */
  async forgotPassword(email: string): Promise<AuthResult> {
    const { error } = await this.supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/auth/update-password',
    });
    return toAuthResult(
      error,
      'Controlla la posta: ti abbiamo inviato un link per reimpostare la password',
    );
  }

  /**
   * Replaces the signed-in user's password and, on success, ends the password recovery.
   *
   * @param newPassword - the password to set
   * @returns whether it succeeded, with an Italian message that can be shown to the user
   */
  async updatePassword(newPassword: string): Promise<AuthResult> {
    const { error } = await this.supabase.auth.updateUser({ password: newPassword });

    if (!error) {
      this.isPasswordRecovery.set(false);
    }
    return toAuthResult(error, 'Password aggiornata');
  }

  /**
   * Leaves the app for Google's sign-in, which returns to it afterwards.
   *
   * @throws the Supabase error when the sign-in cannot start
   */
  async loginWithGoogle(): Promise<void> {
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      throw error;
    }
  }

  getAccessToken(): string | null {
    return this.cachedAccessToken;
  }

  async refreshSession(): Promise<string | null> {
    const {
      data: { session },
      error,
    } = await this.supabase.auth.refreshSession();
    if (error || !session) {
      return null;
    }
    this.cachedAccessToken = session.access_token;
    return session.access_token;
  }

  async logout(): Promise<void> {
    try {
      await this.supabase.auth.signOut();
    } finally {
      this.isAuthenticated.set(false);
      this.currentUser.set(null);
      this.isPasswordRecovery.set(false);
      this.cachedAccessToken = null;
    }
  }
}
