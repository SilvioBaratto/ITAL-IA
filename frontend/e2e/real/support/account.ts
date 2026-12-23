import { expect, test as base, type Page } from '@playwright/test';
import { environment } from '../../../src/environments/environment';
import { SUPABASE_STORAGE_KEY } from '../../support/mock-backend';

/** Whether the run was given an account to sign in with. */
export const HAS_TEST_ACCOUNT = Boolean(process.env['TEST_EMAIL'] && process.env['TEST_PASSWORD']);
export const NEEDS_TEST_ACCOUNT = 'Needs TEST_EMAIL and TEST_PASSWORD, and the API on :3005';

const NO_CONTENT = 204;
const NOT_FOUND = 404;

/** What a test needs of the session it signed in with. */
export interface Session {
  access_token: string;
  user: object;
}

interface SavedPlace {
  id: string;
  authorization: string;
}

/**
 * Signs in with the test account through Supabase, as the app only offers Google, and opens the
 * chat.
 *
 * @param page - a page without a session
 * @returns the session the app now holds
 * @throws when Supabase refuses the sign-in
 */
export async function signIn(page: Page): Promise<Session> {
  const response = await page.request.post(
    `${environment.supabaseUrl}/auth/v1/token?grant_type=password`,
    {
      headers: { apikey: environment.supabasePublishableKey },
      data: { email: process.env['TEST_EMAIL'], password: process.env['TEST_PASSWORD'] },
    },
  );
  // The body stays out of the message, as it can name the account.
  expect(response.ok(), `Supabase sign-in answered ${response.status()}`).toBe(true);
  const session = (await response.json()) as Session;

  // The session has to be stored under the app's own origin.
  await page.goto('/login');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SUPABASE_STORAGE_KEY,
    JSON.stringify(session),
  ] as const);
  await page.goto('/');
  await expect(page).toHaveURL('/');
  return session;
}

/**
 * Builds the headers that let the app read a reply a spec serves in place of the real one.
 *
 * @param baseURL - the address of the app under test
 * @returns CORS headers for the app's origin, credentials included
 */
export const corsHeaders = (baseURL: string) => ({
  'access-control-allow-origin': new URL(baseURL).origin,
  'access-control-allow-credentials': 'true',
});

// Whatever would change the account for good or send mail is answered here, so that it never
// reaches Supabase or the API.
async function answerAccountChanges(page: Page, baseURL: string): Promise<void> {
  const headers = corsHeaders(baseURL);

  await page.route(/\/auth\/v1\/user(\?.*)?$/, (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ headers, json: { id: 'mock-user-id', email: process.env['TEST_EMAIL'] } })
      : route.fallback(),
  );
  await page.route(/\/auth\/v1\/recover/, (route) => route.fulfill({ headers, json: {} }));
  await page.route(/\/api\/v1\/auth\/account$/, (route) =>
    route.fulfill({ status: NO_CONTENT, headers }),
  );
  // A real sign-out ends every session of the account, those of its owner included.
  await page.route(/\/auth\/v1\/logout/, (route) => route.fulfill({ status: NO_CONTENT, headers }));
}

function recordSavedPlaces(page: Page): Promise<SavedPlace>[] {
  const saved: Promise<SavedPlace>[] = [];
  page.on('response', (response) => {
    const request = response.request();
    const isSave =
      request.method() === 'POST' && request.url() === `${environment.apiUrl}saved-items`;
    if (!isSave || !response.ok()) return;
    saved.push(
      response.json().then(({ id }) => ({ id, authorization: request.headers()['authorization'] })),
    );
  });
  return saved;
}

async function removeSavedPlaces(page: Page, places: SavedPlace[]): Promise<void> {
  for (const { id, authorization } of places) {
    const response = await page.request.delete(`${environment.apiUrl}saved-items/${id}`, {
      headers: { authorization },
    });
    // Not found: the test has already removed it through the app.
    expect([NO_CONTENT, NOT_FOUND]).toContain(response.status());
  }
}

/**
 * The test for specs that run against the real backend. It leaves the account as it found it: what
 * would change or delete it is faked, and a place saved during a test is removed afterwards, also
 * when the test fails.
 */
export const test = base.extend<{ accountKeptAsFound: void }>({
  accountKeptAsFound: [
    async ({ page, baseURL }, use) => {
      await answerAccountChanges(page, baseURL!);
      const saved = recordSavedPlaces(page);
      await use();
      await removeSavedPlaces(page, await Promise.all(saved));
    },
    { auto: true },
  ],
});
