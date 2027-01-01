import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';

import { AuthService } from '../services/auth.service';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  async function returnUrlFor(url: string): Promise<unknown> {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            waitUntilInitialized: () => Promise.resolve(),
            isAuthenticated: () => false,
          },
        },
      ],
    });
    const redirect = (await TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    )) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(redirect)).toMatch(/^\/login\?/);
    return redirect.queryParams['returnUrl'];
  }

  it('never carries the tokens of a Google return into the query', async () => {
    const returnUrl = await returnUrlFor('/#access_token=a&refresh_token=r&token_type=bearer');

    expect(returnUrl).toBe('/');
  });

  it('keeps the report of a refused sign-in for the sign-in screen', async () => {
    const refusal = '/#error=access_denied&error_description=No';

    expect(await returnUrlFor(refusal)).toBe(refusal);
  });
});
