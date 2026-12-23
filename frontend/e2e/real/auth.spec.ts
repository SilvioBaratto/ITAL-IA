import { expect, type Page } from '@playwright/test';
import {
  HAS_TEST_ACCOUNT,
  NEEDS_TEST_ACCOUNT,
  signIn,
  SUPABASE_STORAGE_KEY,
  test,
  type Session,
} from './support/account';

// Signed in with a real account against the real backend; `e2e/auth.spec.ts` covers what needs no
// account.

const UNAUTHORIZED = 401;
const BAD_REQUEST = 400;
const SESSION_SECONDS = 3600;
const RENEWED_TOKEN = 'renewed-token';
const NEW_PASSWORD = 'Password123!';
const OTHER_PASSWORD = 'DifferentPassword!';
const REFRESH_REQUEST = /\/auth\/v1\/token\?grant_type=refresh_token/;
const SAVED_REQUEST = /\/api\/v1\/saved-items/;
const ANY_API_REQUEST = /\/api\/v1\//;
const GUEST_PAGES = ['/login', '/auth/forgot-password'];

test.skip(!HAS_TEST_ACCOUNT, NEEDS_TEST_ACCOUNT);
// A trace would record the password that signs in.
test.use({ trace: 'off' });

const googleButton = (page: Page) => page.getByRole('button', { name: 'Accedi con Google' });
const signOutButton = (page: Page) => page.getByRole('button', { name: 'Esci' });
const newPasswordField = (page: Page) => page.getByLabel('Nuova password');
const confirmPasswordField = (page: Page) => page.getByLabel('Conferma password');
const updatePasswordButton = (page: Page) =>
  page.getByRole('button', { name: 'Aggiorna la password' });
const savedHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Salvati' });

const corsHeaders = (baseURL: string) => ({
  'access-control-allow-origin': new URL(baseURL).origin,
  'access-control-allow-credentials': 'true',
});

for (const path of GUEST_PAGES) {
  test(`${path} sends a signed-in user to the chat`, async ({ page }) => {
    await signIn(page);

    await page.goto(path);

    await expect(page).toHaveURL('/');
  });
}

test('a protected page opens after signing in', async ({ page }) => {
  await page.goto('/saved');
  await expect(page).toHaveURL(/\/login\?returnUrl=/);

  await signIn(page);
  await page.goto('/saved');

  await expect(savedHeading(page)).toBeVisible();
});

test.describe('Update password', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await page.goto('/auth/update-password');
  });

  test('shows the form to a signed-in user', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1, name: 'Nuova password' })).toBeVisible();
    await expect(newPasswordField(page)).toBeVisible();
    await expect(confirmPasswordField(page)).toBeVisible();
    await expect(updatePasswordButton(page)).toBeVisible();
  });

  test('says when the passwords do not match', async ({ page }) => {
    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(OTHER_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(page.getByText('Le password non coincidono')).toBeVisible();
  });

  test('confirms the change and returns to the chat', async ({ page }) => {
    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(NEW_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(page.getByRole('main').getByText('Password aggiornata')).toBeVisible();
    await expect(page).toHaveURL('/');
  });
});

test('signing out clears the session, and signing in restores access', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop only: the sign-out button is in the sidebar');
  await signIn(page);

  await signOutButton(page).click();
  await expect(page).toHaveURL('/login');
  expect(await page.evaluate((key) => localStorage.getItem(key), SUPABASE_STORAGE_KEY)).toBeNull();
  await expect(googleButton(page)).toBeVisible();
  await signIn(page);

  await expect(signOutButton(page)).toBeVisible();
});

test.describe('A token refused mid-session', () => {
  const renewed = (session: Session) => ({
    access_token: RENEWED_TOKEN,
    refresh_token: 'renewed-refresh-token',
    token_type: 'bearer',
    expires_in: SESSION_SECONDS,
    user: session.user,
  });

  test('is refreshed, and the request sent again', async ({ page, baseURL }) => {
    const session = await signIn(page);
    const headers = corsHeaders(baseURL!);
    const tokensSent: string[] = [];
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ headers, json: renewed(session) }),
    );
    // Faked whole, as the real API would refuse the made-up token too.
    await page.route(SAVED_REQUEST, (route) => {
      const token = route.request().headers()['authorization'];
      tokensSent.push(token);
      return token === `Bearer ${RENEWED_TOKEN}`
        ? route.fulfill({ headers, json: { data: [], total: 0, limit: 20, offset: 0 } })
        : route.fulfill({ status: UNAUTHORIZED, headers, json: { message: 'Unauthorized' } });
    });

    await page.goto('/saved');

    await expect(savedHeading(page)).toBeVisible();
    await expect.poll(() => tokensSent).toContain(`Bearer ${RENEWED_TOKEN}`);
    await expect(page).toHaveURL('/saved');
  });

  test('ends on the sign-in screen when it cannot be refreshed', async ({ page, baseURL }) => {
    await signIn(page);
    const headers = corsHeaders(baseURL!);
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ status: BAD_REQUEST, headers, json: { error: 'invalid_grant' } }),
    );
    await page.route(ANY_API_REQUEST, (route) =>
      route.fulfill({ status: UNAUTHORIZED, headers, json: { message: 'Unauthorized' } }),
    );

    await page.goto('/saved');

    await expect(page).toHaveURL(/\/login/);
    await expect(googleButton(page)).toBeVisible();
  });
});
