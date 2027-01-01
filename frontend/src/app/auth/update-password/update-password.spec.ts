import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { User } from '@supabase/supabase-js';

import { AuthResult, AuthService } from '../../services/auth.service';
import { UpdatePasswordComponent } from './update-password';

const PATH = '/auth/update-password';
const EMAIL = 'anna@example.com';
const PASSWORD = 'Password123!';
const REFUSED_LINK = `${PATH}#error=access_denied&error_code=otp_expired`;
const LINK_REFUSED_COPY = 'Il link non è valido o è scaduto';
const NO_SESSION_COPY = 'Nessuna sessione di recupero trovata';

describe('UpdatePasswordComponent', () => {
  function authStub({ signedIn = true, initialized = true } = {}) {
    return {
      isInitialized: signal(initialized),
      isAuthenticated: signal(signedIn),
      currentUser: signal(signedIn ? ({ id: 'user-1', email: EMAIL } as User) : null),
      updatePassword: vi.fn<AuthService['updatePassword']>(),
    };
  }

  async function render(auth: ReturnType<typeof authStub>, url = PATH) {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: 'auth/update-password', component: UpdatePasswordComponent }]),
        { provide: AuthService, useValue: auth },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    const screen = harness.routeNativeElement!;
    const field = (control: string) =>
      screen.querySelector<HTMLInputElement>(`[formcontrolname="${control}"]`)!;
    const fill = (control: string) => {
      field(control).value = PASSWORD;
      field(control).dispatchEvent(new Event('input'));
    };
    return {
      harness,
      screen,
      text: () => screen.textContent!,
      link: (href: string) => screen.querySelector(`a[href="${href}"]`),
      submit: () => {
        fill('password');
        fill('confirmPassword');
        screen.querySelector('form')!.dispatchEvent(new Event('submit'));
      },
    };
  }

  it('names the account whose password the form changes, for password managers too', async () => {
    const { screen, link } = await render(authStub());

    const username = screen.querySelector<HTMLInputElement>('input[autocomplete="username"]')!;

    expect(username.value).toBe(EMAIL);
    expect(username.readOnly).toBe(true);
    expect(link('/')).not.toBeNull();
    expect(link('/login')).toBeNull();
  });

  it('shows neither the form nor a verdict until the session is known', async () => {
    const { screen, text } = await render(authStub({ signedIn: false, initialized: false }));

    expect(screen.querySelector('app-page-spinner')).not.toBeNull();
    expect(screen.querySelector('form')).toBeNull();
    expect(text()).not.toContain(NO_SESSION_COPY);
  });

  it('takes the form and its heading away when the session is lost', async () => {
    const auth = authStub();
    const { harness, screen, text, link } = await render(auth);

    auth.isAuthenticated.set(false);
    await harness.fixture.whenStable();

    expect(screen.querySelector('form')).toBeNull();
    expect(text()).not.toContain('Inserisci qui sotto');
    expect(text()).toContain(NO_SESSION_COPY);
    expect(link('/login')).not.toBeNull();
    expect(link('/auth/forgot-password')).not.toBeNull();
  });

  it.each([REFUSED_LINK, `${PATH}?error=access_denied`])(
    'says that a refused link has expired and offers a new one to a visitor (%s)',
    async (refusedLink) => {
      const { screen, text, link } = await render(authStub({ signedIn: false }), refusedLink);

      expect(text()).toContain(LINK_REFUSED_COPY);
      expect(screen.querySelector('form')).toBeNull();
      expect(link('/auth/forgot-password')).not.toBeNull();
    },
  );

  it('does not offer to change the signed-in password when the link was refused', async () => {
    const { screen, text, link } = await render(authStub(), REFUSED_LINK);

    expect(text()).toContain(LINK_REFUSED_COPY);
    expect(screen.querySelector('form')).toBeNull();
    // The page that sends links turns a signed-in user back.
    expect(link('/auth/forgot-password')).toBeNull();
    expect(link('/')).not.toBeNull();
  });

  it('stays where the user went when the screen was left during the request', async () => {
    const auth = authStub();
    let answer!: (result: AuthResult) => void;
    auth.updatePassword.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { harness, submit } = await render(auth);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    submit();

    harness.fixture.destroy();
    vi.useFakeTimers();
    answer({ success: true, message: 'Password aggiornata' });
    await vi.runAllTimersAsync();

    expect(navigate).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
