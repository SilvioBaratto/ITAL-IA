import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SUPABASE_CLIENT } from '../../services/auth.service';
import { LoginComponent } from './login';

const FAILURE_COPY = 'Accesso con Google non riuscito. Riprova';

describe('LoginComponent', () => {
  // The real AuthService stays in between, so that an error Supabase returns is covered too.
  function render(signInWithOAuth: () => Promise<unknown>) {
    const auth = {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(),
      signInWithOAuth,
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: SUPABASE_CLIENT, useValue: { auth } },
      ],
    });
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const screen: HTMLElement = fixture.nativeElement;
    return {
      button: screen.querySelector('button')!,
      alertText: () => screen.querySelector('[role="alert"]')?.textContent?.trim(),
    };
  }

  it.each([
    ['returns an error', () => Promise.resolve({ error: { message: 'Provider is not enabled' } })],
    ['throws', () => Promise.reject(new Error('Network down'))],
  ])('says so in Italian and frees the button when Supabase %s', async (_, reply) => {
    const signInWithOAuth = vi.fn(reply);
    const { button, alertText } = render(signInWithOAuth);

    button.click();

    await vi.waitFor(() => expect(alertText()).toBe(FAILURE_COPY));
    await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull());
    button.click();
    expect(signInWithOAuth).toHaveBeenCalledTimes(2);
    expect(signInWithOAuth).toHaveBeenLastCalledWith(
      expect.objectContaining({ provider: 'google' }),
    );
  });
});
