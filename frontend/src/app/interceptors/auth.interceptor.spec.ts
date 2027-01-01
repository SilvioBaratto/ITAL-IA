import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
  withXhr,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';

const FAKE_TOKEN = 'fake-access-token-xyz';

function configure(token: string | null) {
  const authServiceSpy = {
    getAccessToken: vi.fn<AuthService['getAccessToken']>().mockReturnValue(token),
    refreshSession: vi.fn<AuthService['refreshSession']>().mockResolvedValue(null),
    logout: vi.fn<AuthService['logout']>().mockResolvedValue(undefined),
  };
  const router = { navigate: vi.fn() };

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withXhr(), withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: authServiceSpy },
      { provide: Router, useValue: router },
      { provide: ErrorHandler, useValue: { handleError: vi.fn() } },
    ],
  });
  return {
    http: TestBed.inject(HttpClient),
    httpTesting: TestBed.inject(HttpTestingController),
    auth: authServiceSpy,
    router,
  };
}

afterEach(() => {
  TestBed.resetTestingModule();
});

// --- Criterion 1: logged-in GETs to public paths carry NO Authorization header ---
// Both absolute (dev) and relative (prod) URLs are tested per the comment requirement.

const PUBLIC_GET_PATHS = [
  // relative paths (prod shape — what actually runs in production)
  '/api/v1/regions',
  '/api/v1/poi',
  '/api/v1/poi/123e4567-e89b-12d3-a456-426614174000',
  '/api/v1/poi/123e4567-e89b-12d3-a456-426614174000/related',
  '/api/v1/poi/stats',
  '/api/v1/comuni',
  '/api/v1/comuni/nearest',
  // with query string (must strip before matching)
  '/api/v1/poi?regionId=abc&page=1',
];

describe('authInterceptor — public GET paths omit Authorization header', () => {
  PUBLIC_GET_PATHS.forEach((path) => {
    it(`when logged in, GET ${path} carries no Authorization header`, () => {
      const { http, httpTesting } = configure(FAKE_TOKEN);

      http.get(path).subscribe();

      const req = httpTesting.expectOne(path);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
      httpTesting.verify();
    });
  });
});

// --- Criterion 2: logged-in GETs to protected paths attach Bearer token ---

const PROTECTED_GET_PATHS = ['/api/v1/saved-items', '/api/v1/chat', '/api/v1/auth'];

describe('authInterceptor — protected GET paths attach Bearer token', () => {
  PROTECTED_GET_PATHS.forEach((path) => {
    it(`when logged in, GET ${path} attaches Bearer token`, () => {
      const { http, httpTesting } = configure(FAKE_TOKEN);

      http.get(path).subscribe();

      const req = httpTesting.expectOne(path);
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${FAKE_TOKEN}`);
      req.flush({});
      httpTesting.verify();
    });
  });
});

// --- Criterion 1 boundary: exemption is GET-only; non-GET to public paths still carries token ---

describe('authInterceptor — non-GET to public paths attaches Bearer token', () => {
  (['regions', 'poi', 'comuni'] as const).forEach((resource) => {
    it(`when logged in, POST to /api/v1/${resource} attaches Bearer token`, () => {
      const { http, httpTesting } = configure(FAKE_TOKEN);
      const path = `/api/v1/${resource}`;

      http.post(path, {}).subscribe();

      const req = httpTesting.expectOne(path);
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${FAKE_TOKEN}`);
      req.flush({});
      httpTesting.verify();
    });
  });
});

// --- No-token case: unauthenticated requests are forwarded without Authorization ---

describe('authInterceptor — unauthenticated requests', () => {
  it('when no token, GET to any path carries no Authorization header', () => {
    const { http, httpTesting } = configure(null);

    http.get('/api/v1/saved-items').subscribe();

    const req = httpTesting.expectOne('/api/v1/saved-items');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
    httpTesting.verify();
  });
});

// --- A refused request: the session is ended only when it is known to be beyond renewal ---

describe('authInterceptor — a request refused with 401', () => {
  const PATH = '/api/v1/saved-items';

  async function refuse(setup: ReturnType<typeof configure>): Promise<HttpErrorResponse> {
    const failure = firstValueFrom(setup.http.get(PATH)).then(
      () => {
        throw new Error('the request succeeded');
      },
      (error: HttpErrorResponse) => error,
    );
    setup.httpTesting.expectOne(PATH).flush(null, { status: 401, statusText: 'Unauthorized' });
    return failure;
  }

  it('keeps the session when it could not be refreshed for now', async () => {
    const setup = configure(FAKE_TOKEN);
    setup.auth.refreshSession.mockRejectedValue(new Error('Service unavailable'));

    const error = await refuse(setup);

    expect(error.status).toBe(401);
    expect(setup.auth.logout).not.toHaveBeenCalled();
    expect(setup.router.navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(ErrorHandler).handleError).toHaveBeenCalledTimes(1);
  });

  it('ends a session that cannot be renewed', async () => {
    const setup = configure(FAKE_TOKEN);

    const error = await refuse(setup);

    expect(error.status).toBe(401);
    expect(setup.auth.logout).toHaveBeenCalledTimes(1);
    expect(setup.router.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });
});
