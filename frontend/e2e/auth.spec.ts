import { expect, test, type Page } from '@playwright/test';
import {
  accountMenuButton,
  ANY_API_REQUEST,
  confirmPasswordField,
  emailField,
  errorAlert,
  firstSavedPlace,
  FORGOT_PASSWORD_PATH,
  googleButton,
  GUEST_PAGES,
  INVALID_GRANT_REPLY,
  LOGIN_PATH,
  LOGIN_URL,
  mainLandmark,
  menuItem,
  mismatchError,
  navigationLink,
  NEW_PASSWORD,
  newPasswordField,
  newPasswordHeading,
  OTHER_PASSWORD,
  pageHeading,
  passwordUpdatedNotice,
  PROFILE_PATH,
  RECOVER_REQUEST,
  REFRESH_REQUEST,
  RENEWED_TOKEN,
  renewedSession,
  SAVED_PATH,
  SAVED_REQUEST,
  SENDING_LINK_LABEL,
  sendLinkButton,
  SESSION_SECONDS,
  signOutButton,
  storedSession,
  UNAUTHORIZED_REPLY,
  UPDATE_PASSWORD_PATH,
  updatePasswordButton,
} from './support/app-elements';
import { mockBackend } from './support/mock-backend';
import { FAKE_USER } from './support/mock-data';
import { CORS, heldAnswer } from './support/spec-replies';

const REFUSED = { ...UNAUTHORIZED_REPLY, headers: CORS };
const TOO_MANY_REQUESTS = 429;
const FOUND = 302;
const AUTHORIZE_REQUEST = /\/auth\/v1\/authorize/;
const EMAIL_ADDRESS = 'test@example.com';
// What Google's sign-in puts in the address when it sends the browser back to the app.
const RETURNED_SESSION = `#access_token=e2e&refresh_token=e2e&expires_in=${SESSION_SECONDS}&token_type=bearer`;
const PROTECTED_PAGES = [
  { path: SAVED_PATH, heading: 'Salvati' },
  { path: PROFILE_PATH, heading: 'Profilo' },
];

/** Stands in for Google, which sends the browser back to the app already signed in. */
async function answerGoogleSignIn(page: Page, baseURL: string): Promise<void> {
  const location = `${new URL(baseURL).origin}/${RETURNED_SESSION}`;
  await page.route(AUTHORIZE_REQUEST, (route) =>
    route.fulfill({ status: FOUND, headers: { location } }),
  );
}

/** The phone keeps the sign-out in the account menu, wider windows in the side navigation. */
async function signOut(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) {
    await accountMenuButton(page).click();
    await menuItem(page, 'Esci').click();
  } else {
    await signOutButton(page).click();
  }
}

test.describe('Sign-in screen', () => {
  test('greets in Italian and offers Google sign-in', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto(LOGIN_PATH);

    await expect(page.getByText('ITAL-IA').first()).toBeVisible();
    await expect(pageHeading(page, 'Bentornato')).toBeVisible();
    await expect(googleButton(page)).toBeVisible();
  });

  test('pressing the button starts the Google sign-in', async ({ page, baseURL }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto(LOGIN_PATH);

    const authorization = page.waitForRequest(AUTHORIZE_REQUEST);
    await googleButton(page).click();

    const query = new URL((await authorization).url()).searchParams;
    expect(query.get('provider')).toBe('google');
    expect(query.get('redirect_to')).toBe(new URL(baseURL!).origin);
  });
});

test.describe('Forgot password flow', () => {
  test('renders form, submits email, and shows confirmation message', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    // Held back so that the busy button can be inspected before the answer arrives.
    const answer = heldAnswer();
    await page.route(RECOVER_REQUEST, async (route) => {
      await answer.released;
      await route.fallback();
    });
    await page.goto(FORGOT_PASSWORD_PATH);
    await expect(pageHeading(page, 'Reimposta la password')).toBeVisible();

    await emailField(page).fill('nome');
    await emailField(page).blur();
    await expect(page.getByText('Indirizzo email non valido')).toBeVisible();
    await emailField(page).fill(EMAIL_ADDRESS);
    await sendLinkButton(page).click();
    await expect(sendLinkButton(page)).toHaveAccessibleName(SENDING_LINK_LABEL);
    await expect(sendLinkButton(page)).toBeDisabled();
    answer.release();

    await expect(
      mainLandmark(page).getByText(
        'Controlla la posta: ti abbiamo inviato un link per reimpostare la password',
      ),
    ).toBeVisible();
    await expect(sendLinkButton(page)).toBeHidden();
    await expect(page.getByRole('link', { name: "Torna all'accesso" })).toBeVisible();
  });

  test('shows a Supabase refusal in Italian', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.route(RECOVER_REQUEST, (route) =>
      route.fulfill({ status: TOO_MANY_REQUESTS, json: { msg: 'email rate limit exceeded' } }),
    );

    await page.goto(FORGOT_PASSWORD_PATH);
    await emailField(page).fill(EMAIL_ADDRESS);
    await sendLinkButton(page).click();

    await expect(errorAlert(page)).toHaveText('Troppi tentativi. Riprova tra qualche minuto');
  });
});

test.describe('Update password flow', () => {
  test('shows form when user is authenticated', async ({ page }) => {
    await mockBackend(page);
    await page.goto(UPDATE_PASSWORD_PATH);

    await expect(newPasswordHeading(page)).toBeVisible();
    await expect(newPasswordField(page)).toBeVisible();
    await expect(confirmPasswordField(page)).toBeVisible();
    await expect(updatePasswordButton(page)).toBeVisible();
  });

  test('mismatched passwords say so in Italian', async ({ page }) => {
    await mockBackend(page);
    await page.goto(UPDATE_PASSWORD_PATH);

    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(OTHER_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(mismatchError(page)).toBeVisible();

    // Correcting either field has to clear the error, not only the confirmation
    await newPasswordField(page).fill(OTHER_PASSWORD);
    await expect(mismatchError(page)).toBeHidden();
    await expect(updatePasswordButton(page)).toBeEnabled();
  });

  test('shows success message and redirects to home after update', async ({ page }) => {
    await mockBackend(page);
    await page.goto(UPDATE_PASSWORD_PATH);

    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(NEW_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(passwordUpdatedNotice(page)).toBeVisible();
    await page.waitForURL('/');
  });

  test('says there is no recovery session when visited signed out', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto(UPDATE_PASSWORD_PATH);

    await expect(page.getByText('Nessuna sessione di recupero trovata')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Reimposta la password' })).toBeVisible();
  });
});

test.describe('Guarded pages', () => {
  for (const { path, heading } of PROTECTED_PAGES) {
    test(`${path} asks a visitor to sign in, and opens afterwards`, async ({ page, baseURL }) => {
      await mockBackend(page, { signedIn: false });
      await answerGoogleSignIn(page, baseURL!);

      await page.goto(path);
      await page.waitForURL(/\/login\?/);
      expect(new URL(page.url()).searchParams.get('returnUrl')).toBe(path);
      await googleButton(page).click();
      await expect(navigationLink(page, 'Chat')).toBeVisible();
      await page.goto(path);

      await expect(pageHeading(page, heading)).toBeVisible();
    });
  }

  for (const path of GUEST_PAGES) {
    test(`${path} sends a signed-in user to the chat`, async ({ page }) => {
      await mockBackend(page);

      await page.goto(path);

      await expect(page).toHaveURL('/');
    });
  }
});

test.describe('Session', () => {
  test('signing out clears it, and Google sign-in brings it back', async ({
    page,
    baseURL,
    isMobile,
  }) => {
    await mockBackend(page);
    await answerGoogleSignIn(page, baseURL!);
    await page.goto('/');

    await signOut(page, isMobile);
    await expect(page).toHaveURL(LOGIN_PATH);
    expect(await storedSession(page)).toBeNull();
    await googleButton(page).click();

    await expect(navigationLink(page, 'Chat')).toBeVisible();
    expect(await storedSession(page)).not.toBeNull();
  });

  test('a request refused for an old token is sent again with a new one', async ({ page }) => {
    await mockBackend(page);
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ headers: CORS, json: renewedSession(FAKE_USER) }),
    );
    // Every request with the old token is refused: the app may drop one and send another.
    await page.route(SAVED_REQUEST, (route) =>
      route.request().headers()['authorization'] === `Bearer ${RENEWED_TOKEN}`
        ? route.fallback()
        : route.fulfill(REFUSED),
    );

    await page.goto(SAVED_PATH);

    await expect(firstSavedPlace(page)).toBeVisible();
  });

  test('one that cannot be refreshed ends on the sign-in screen', async ({ page }) => {
    await mockBackend(page);
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ ...INVALID_GRANT_REPLY, headers: CORS }),
    );
    await page.route(ANY_API_REQUEST, (route) => route.fulfill(REFUSED));

    await page.goto(SAVED_PATH);

    await expect(page).toHaveURL(LOGIN_URL);
    await expect(googleButton(page)).toBeVisible();
  });
});
