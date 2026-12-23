import { expect } from '@playwright/test';
import {
  ANY_API_REQUEST,
  BAD_REQUEST,
  confirmPasswordField,
  googleButton,
  GUEST_PAGES,
  mismatchError,
  NEW_PASSWORD,
  newPasswordField,
  newPasswordHeading,
  OTHER_PASSWORD,
  passwordUpdatedNotice,
  REFRESH_REQUEST,
  RENEWED_TOKEN,
  renewedSession,
  SAVED_REQUEST,
  savedHeading,
  signOutButton,
  storedSession,
  UNAUTHORIZED_REPLY,
  updatePasswordButton,
} from '../support/app-elements';
import { corsHeaders, HAS_TEST_ACCOUNT, NEEDS_TEST_ACCOUNT, signIn, test } from './support/account';

// Signed in with a real account against the real backend; `e2e/auth.spec.ts` covers what needs no
// account.

test.skip(!HAS_TEST_ACCOUNT, NEEDS_TEST_ACCOUNT);
// A trace would record the password that signs in.
test.use({ trace: 'off' });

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
    await expect(newPasswordHeading(page)).toBeVisible();
    await expect(newPasswordField(page)).toBeVisible();
    await expect(confirmPasswordField(page)).toBeVisible();
    await expect(updatePasswordButton(page)).toBeVisible();
  });

  test('says when the passwords do not match', async ({ page }) => {
    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(OTHER_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(mismatchError(page)).toBeVisible();
  });

  test('confirms the change and returns to the chat', async ({ page }) => {
    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(NEW_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(passwordUpdatedNotice(page)).toBeVisible();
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
  expect(await storedSession(page)).toBeNull();
  await expect(googleButton(page)).toBeVisible();
  await signIn(page);

  await expect(signOutButton(page)).toBeVisible();
});

test.describe('A token refused mid-session', () => {
  test('is refreshed, and the request sent again', async ({ page, baseURL }) => {
    const session = await signIn(page);
    const headers = corsHeaders(baseURL!);
    const tokensSent: string[] = [];
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ headers, json: renewedSession(session.user) }),
    );
    // Faked whole, as the real API would refuse the made-up token too.
    await page.route(SAVED_REQUEST, (route) => {
      const token = route.request().headers()['authorization'];
      tokensSent.push(token);
      return token === `Bearer ${RENEWED_TOKEN}`
        ? route.fulfill({ headers, json: { data: [], total: 0, limit: 20, offset: 0 } })
        : route.fulfill({ ...UNAUTHORIZED_REPLY, headers });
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
    await page.route(ANY_API_REQUEST, (route) => route.fulfill({ ...UNAUTHORIZED_REPLY, headers }));

    await page.goto('/saved');

    await expect(page).toHaveURL(/\/login/);
    await expect(googleButton(page)).toBeVisible();
  });
});
