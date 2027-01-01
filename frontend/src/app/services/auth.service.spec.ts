import { TestBed } from '@angular/core/testing';
import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { AuthRetryableFetchError, Session, User } from '@supabase/supabase-js';
import { AuthService, SUPABASE_CLIENT } from './auth.service';

// ── Mock factory ──────────────────────────────────────────────────────────────

interface MockSupabaseSetup {
  session?: Session | null;
  getSessionRejects?: boolean;
}

function makeUser(id = 'user-1'): User {
  return { id, email: 'test@example.com' } as User;
}

function makeSession(userId = 'user-1', token = 'access-token'): Session {
  return { access_token: token, refresh_token: 'rt', user: makeUser(userId) } as Session;
}

function makeMockSupabase(opts: MockSupabaseSetup = {}) {
  let authStateCallback: ((event: string, session: Session | null) => void) | null = null;

  const auth = {
    getSession: vi
      .fn()
      .mockReturnValue(
        opts.getSessionRejects
          ? Promise.reject(new Error('Supabase error'))
          : Promise.resolve({ data: { session: opts.session ?? null }, error: null }),
      ),
    onAuthStateChange: vi
      .fn()
      .mockImplementation((cb: (event: string, session: Session | null) => void) => {
        authStateCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
    signInWithPassword: vi.fn().mockReturnValue(Promise.resolve({ error: null })),
    signUp: vi.fn().mockReturnValue(Promise.resolve({ error: null })),
    signOut: vi.fn().mockReturnValue(Promise.resolve({ error: null })),
    refreshSession: vi
      .fn()
      .mockReturnValue(Promise.resolve({ data: { session: makeSession() }, error: null })),
    resetPasswordForEmail: vi.fn().mockReturnValue(Promise.resolve({ error: null })),
    updateUser: vi.fn().mockReturnValue(Promise.resolve({ error: null })),
    signInWithOAuth: vi.fn().mockReturnValue(Promise.resolve({ error: null })),
  };

  const client = { auth };

  return {
    client,
    triggerAuthChange: (event: string, session: Session | null) =>
      authStateCallback?.(event, session),
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('AuthService', () => {
  function setup(opts: MockSupabaseSetup = {}) {
    const { client, triggerAuthChange } = makeMockSupabase(opts);

    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), { provide: SUPABASE_CLIENT, useValue: client }],
    });

    const service = TestBed.inject(AuthService);
    return { service, authSpy: client.auth, triggerAuthChange };
  }

  // ── Initialisation ────────────────────────────────────────────────────────

  it('sets isAuthenticated=true and caches the token when session exists', async () => {
    const { service } = setup({ session: makeSession('u1', 'tok') });
    await service.waitUntilInitialized();
    expect(service.isAuthenticated()).toBe(true);
    expect(service.currentUser()?.id).toBe('u1');
    expect(service.getAccessToken()).toBe('tok');
    expect(service.isInitialized()).toBe(true);
  });

  it('sets isAuthenticated=false when no session exists', async () => {
    const { service } = setup({ session: null });
    await service.waitUntilInitialized();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(service.getAccessToken()).toBeNull();
    expect(service.isInitialized()).toBe(true);
  });

  it('sets isAuthenticated=false and isInitialized=true when getSession throws', async () => {
    const { service } = setup({ getSessionRejects: true });
    await service.waitUntilInitialized();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.isInitialized()).toBe(true);
  });

  // ── onAuthStateChange ─────────────────────────────────────────────────────

  it('updates signals on SIGNED_IN auth state change', async () => {
    const { service, triggerAuthChange } = setup({ session: null });
    await service.waitUntilInitialized();
    triggerAuthChange('SIGNED_IN', makeSession('u2', 'new-tok'));
    expect(service.isAuthenticated()).toBe(true);
    expect(service.currentUser()?.id).toBe('u2');
    expect(service.getAccessToken()).toBe('new-tok');
  });

  it('clears signals on SIGNED_OUT auth state change', async () => {
    const { service, triggerAuthChange } = setup({ session: makeSession() });
    await service.waitUntilInitialized();
    triggerAuthChange('SIGNED_OUT', null);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(service.getAccessToken()).toBeNull();
  });

  it('sets isPasswordRecovery=true on PASSWORD_RECOVERY event', async () => {
    const { service, triggerAuthChange } = setup({ session: null });
    await service.waitUntilInitialized();
    triggerAuthChange('PASSWORD_RECOVERY', makeSession());
    expect(service.isPasswordRecovery()).toBe(true);
  });

  // ── email and password ────────────────────────────────────────────────────

  it('login sends the email and password and reports success in Italian', async () => {
    const { service, authSpy } = setup();
    const result = await service.login('a@b.com', 'pass');
    expect(authSpy.signInWithPassword).toHaveBeenCalledWith({
      email: 'a@b.com',
      password: 'pass',
    });
    expect(result).toEqual({ success: true, message: 'Accesso effettuato' });
  });

  it('login reports a refusal without its English wording', async () => {
    const { service, authSpy } = setup();
    authSpy.signInWithPassword.mockReturnValue(
      Promise.resolve({ error: { message: 'Invalid login credentials' } }),
    );
    const result = await service.login('a@b.com', 'wrong');
    expect(result).toEqual({ success: false, message: 'Qualcosa è andato storto. Riprova' });
  });

  it('signup sends the email and password and asks to confirm the account', async () => {
    const { service, authSpy } = setup();
    const result = await service.signup('a@b.com', 'pass');
    expect(authSpy.signUp).toHaveBeenCalledWith({ email: 'a@b.com', password: 'pass' });
    expect(result).toEqual({
      success: true,
      message: 'Controlla la posta per confermare il tuo account',
    });
  });

  it('signup reports a Supabase error in Italian', async () => {
    const { service, authSpy } = setup();
    authSpy.signUp.mockReturnValue(
      Promise.resolve({ error: { message: 'Password should be at least 6 characters.' } }),
    );
    const result = await service.signup('a@b.com', '123');
    expect(result).toEqual({
      success: false,
      message: 'La password deve avere almeno 6 caratteri',
    });
  });

  it('loginWithGoogle rejects with the error Supabase returns', async () => {
    const { service, authSpy } = setup();
    const error = { message: 'Provider is not enabled' };
    authSpy.signInWithOAuth.mockReturnValue(Promise.resolve({ error }));
    await expect(service.loginWithGoogle()).rejects.toBe(error);
  });

  it('forgotPassword reports the sent link in Italian', async () => {
    const { service } = setup();
    const result = await service.forgotPassword('a@b.com');
    expect(result).toEqual({
      success: true,
      message: 'Controlla la posta: ti abbiamo inviato un link per reimpostare la password',
    });
  });

  it('forgotPassword reports a Supabase error in Italian', async () => {
    const { service, authSpy } = setup();
    authSpy.resetPasswordForEmail.mockReturnValue(
      Promise.resolve({ error: { message: 'Email rate limit exceeded' } }),
    );
    const result = await service.forgotPassword('a@b.com');
    expect(result).toEqual({
      success: false,
      message: 'Troppi tentativi. Riprova tra qualche minuto',
    });
  });

  // ── logout ────────────────────────────────────────────────────────────────

  it('logout resets all signals regardless of signOut result', async () => {
    const { service, authSpy } = setup({ session: makeSession() });
    await service.waitUntilInitialized();
    authSpy.signOut.mockReturnValue(Promise.resolve({ error: { message: 'already signed out' } }));
    await service.logout();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(service.getAccessToken()).toBeNull();
    expect(service.isPasswordRecovery()).toBe(false);
  });

  it('logout signs out this device when the global sign-out fails', async () => {
    const { service, authSpy } = setup({ session: makeSession() });
    authSpy.signOut.mockReturnValueOnce(Promise.resolve({ error: { message: 'offline' } }));

    await service.logout();

    expect(authSpy.signOut.mock.calls).toEqual([[], [{ scope: 'local' }]]);
  });

  it('logout reports why each sign-out was refused', async () => {
    const everywhere = { message: 'offline' };
    const thisDevice = { message: 'storage locked' };
    const { service, authSpy } = setup({ session: makeSession() });
    const report = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
    authSpy.signOut
      .mockReturnValueOnce(Promise.resolve({ error: everywhere }))
      .mockReturnValueOnce(Promise.resolve({ error: thisDevice }));

    await service.logout();

    expect(report.mock.calls).toEqual([[everywhere], [thisDevice]]);
  });

  it('logout signs out once, everywhere, when Supabase accepts it', async () => {
    const { service, authSpy } = setup({ session: makeSession() });

    await service.logout();

    expect(authSpy.signOut.mock.calls).toEqual([[]]);
  });

  // ── refreshSession ────────────────────────────────────────────────────────

  it('refreshSession returns the new access token and updates the cache', async () => {
    const { service, authSpy } = setup();
    authSpy.refreshSession.mockReturnValue(
      Promise.resolve({ data: { session: makeSession('u1', 'fresh-token') }, error: null }),
    );
    const token = await service.refreshSession();
    expect(token).toBe('fresh-token');
    expect(service.getAccessToken()).toBe('fresh-token');
  });

  it('refreshSession returns null on error', async () => {
    const { service, authSpy } = setup();
    authSpy.refreshSession.mockReturnValue(
      Promise.resolve({ data: { session: null }, error: { message: 'expired' } }),
    );
    expect(await service.refreshSession()).toBeNull();
  });

  it('refreshSession rejects with a transient failure, which leaves the session usable', async () => {
    const { service, authSpy } = setup({ session: makeSession('u1', 'tok') });
    await service.waitUntilInitialized();
    const outage = new AuthRetryableFetchError('Service unavailable', 503);
    authSpy.refreshSession.mockReturnValue(
      Promise.resolve({ data: { session: null }, error: outage }),
    );

    await expect(service.refreshSession()).rejects.toBe(outage);

    expect(service.getAccessToken()).toBe('tok');
    expect(service.isAuthenticated()).toBe(true);
  });

  // ── updatePassword ────────────────────────────────────────────────────────

  it('updatePassword returns success and clears isPasswordRecovery', async () => {
    const { service, authSpy, triggerAuthChange } = setup();
    await service.waitUntilInitialized();
    triggerAuthChange('PASSWORD_RECOVERY', makeSession());
    expect(service.isPasswordRecovery()).toBe(true);

    authSpy.updateUser.mockReturnValue(Promise.resolve({ error: null }));
    const result = await service.updatePassword('newpass123');
    expect(result).toEqual({ success: true, message: 'Password aggiornata' });
    expect(service.isPasswordRecovery()).toBe(false);
  });

  it('updatePassword reports a Supabase error in Italian', async () => {
    const { service, authSpy } = setup();
    authSpy.updateUser.mockReturnValue(
      Promise.resolve({ error: { message: 'Password should be at least 6 characters.' } }),
    );
    const result = await service.updatePassword('123');
    expect(result).toEqual({
      success: false,
      message: 'La password deve avere almeno 6 caratteri',
    });
  });
});
