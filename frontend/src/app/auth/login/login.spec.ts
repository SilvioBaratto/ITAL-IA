import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { SUPABASE_CLIENT } from '../../services/auth.service';
import { takeReturnPath } from '../return-path';
import { LoginComponent } from './login';

const FAILURE_COPY = 'Accesso con Google non riuscito. Riprova';
const INCOMPLETE_COPY = 'Accesso con Google non completato. Riprova';
// A sign-in that has left for Google, and so never answers.
const leaving = () => new Promise<never>(() => undefined);

describe('LoginComponent', () => {
  // The real AuthService stays in between, so that an error Supabase returns is covered too.
  function render(signInWithOAuth: () => Promise<unknown>, returnUrl?: string) {
    const auth = {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(),
      signInWithOAuth,
    };
    const queryParamMap = convertToParamMap(returnUrl ? { returnUrl } : {});
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: SUPABASE_CLIENT, useValue: { auth } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap } } },
      ],
    });
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const screen: HTMLElement = fixture.nativeElement;
    return {
      fixture,
      button: screen.querySelector('button')!,
      alertText: () => screen.querySelector('[role="alert"]')?.textContent?.trim(),
    };
  }

  const showPageAgain = (persisted: boolean) =>
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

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

  it('says that a sign-in sent back with a failure was not completed', () => {
    const { alertText } = render(
      leaving,
      '/?error=access_denied#error=access_denied&error_description=User+denied',
    );

    expect(alertText()).toBe(INCOMPLETE_COPY);
  });

  it('says nothing to a visitor who was only turned away from a page', () => {
    const { alertText } = render(leaving, '/saved');

    expect(alertText()).toBeUndefined();
  });

  it('keeps the page the visitor was turned away from before leaving for Google', () => {
    const { button } = render(leaving, '/saved');

    button.click();

    expect(takeReturnPath(vi.fn())).toBe('/saved');
  });

  const reportedErrors = () =>
    vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();

  it('reports why the sign-in could not start', async () => {
    const failure = new Error('Network down');
    const { button } = render(() => Promise.reject(failure), '/saved');
    const report = reportedErrors();

    button.click();

    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(failure));
  });

  it('reports why the page to return to could not be kept', () => {
    const failure = new DOMException('blocked', 'SecurityError');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw failure;
    });
    const { button } = render(leaving, '/saved');
    const report = reportedErrors();

    button.click();

    expect(report).toHaveBeenCalledWith(failure);
  });

  it('frees the button when the browser restores the page it had left', async () => {
    const { fixture, button } = render(leaving);
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-disabled')).toBe('true');

    showPageAgain(false);
    await fixture.whenStable();
    expect(button.getAttribute('aria-disabled')).toBe('true');

    showPageAgain(true);
    await fixture.whenStable();
    expect(button.getAttribute('aria-disabled')).toBeNull();
  });
});
