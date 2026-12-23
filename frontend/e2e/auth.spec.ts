import { expect, test, type Page } from '@playwright/test';
import { CORS, mockBackend, SESSION_SECONDS, SUPABASE_STORAGE_KEY } from './support/mock-backend';
import { FAKE_USER, SAVED_ITEMS } from './support/mock-data';

const UNAUTHORIZED = { status: 401, headers: CORS, json: { message: 'Unauthorized' } };
const TOO_MANY_REQUESTS = 429;
const BAD_REQUEST = 400;
const FOUND = 302;
const RECOVER_REQUEST = /\/auth\/v1\/recover/;
const AUTHORIZE_REQUEST = /\/auth\/v1\/authorize/;
const REFRESH_REQUEST = /\/auth\/v1\/token\?grant_type=refresh_token/;
const SAVED_REQUEST = /\/api\/v1\/saved-items/;
const ANY_API_REQUEST = /\/api\/v1\//;
const EMAIL_ADDRESS = 'test@example.com';
const NEW_PASSWORD = 'Password123!';
const OTHER_PASSWORD = 'DifferentPassword!';
// What Google's sign-in puts in the address when it sends the browser back to the app.
const RETURNED_SESSION = `#access_token=e2e&refresh_token=e2e&expires_in=${SESSION_SECONDS}&token_type=bearer`;
const RENEWED_SESSION = {
  access_token: 'renewed',
  refresh_token: 'e2e',
  token_type: 'bearer',
  expires_in: SESSION_SECONDS,
  user: FAKE_USER,
};
const PROTECTED_PAGES = [
  { path: '/saved', heading: 'Salvati' },
  { path: '/profile', heading: 'Profilo' },
];
const GUEST_PAGES = ['/login', '/auth/forgot-password'];

const mainContent = (page: Page) => page.getByRole('main');
const googleButton = (page: Page) => page.getByRole('button', { name: 'Accedi con Google' });
const emailField = (page: Page) => page.getByLabel('Email');
const sendLinkButton = (page: Page) => page.getByRole('button', { name: 'Invia il link' });
const newPasswordField = (page: Page) => page.getByLabel('Nuova password');
const confirmPasswordField = (page: Page) => page.getByLabel('Conferma password');
const updatePasswordButton = (page: Page) =>
  page.getByRole('button', { name: 'Aggiorna la password' });
const mismatchError = (page: Page) => page.getByText('Le password non coincidono');
const chatLink = (page: Page) =>
  page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('link', {
    name: 'Chat',
  });

const storedSession = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), SUPABASE_STORAGE_KEY);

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
    await page.getByRole('button', { name: 'Menu account' }).click();
    await page.getByRole('menuitem', { name: 'Esci' }).click();
  } else {
    await page.getByRole('button', { name: 'Esci' }).click();
  }
}

test.describe('Sign-in screen', () => {
  test('greets in Italian and offers Google sign-in', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto('/login');

    await expect(page.getByText('ITAL-IA').first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Bentornato' })).toBeVisible();
    await expect(googleButton(page)).toBeVisible();
  });

  test('pressing the button starts the Google sign-in', async ({ page, baseURL }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto('/login');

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
    let releaseAnswer!: () => void;
    const answerReleased = new Promise<void>((resolve) => (releaseAnswer = resolve));
    await page.route(RECOVER_REQUEST, async (route) => {
      await answerReleased;
      await route.fallback();
    });
    await page.goto('/auth/forgot-password');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Reimposta la password' }),
    ).toBeVisible();

    await emailField(page).fill('nome');
    await emailField(page).blur();
    await expect(page.getByText('Indirizzo email non valido')).toBeVisible();
    await emailField(page).fill(EMAIL_ADDRESS);
    await sendLinkButton(page).click();
    await expect(page.getByRole('button', { name: 'Invio in corso…' })).toBeDisabled();
    releaseAnswer();

    await expect(
      mainContent(page).getByText(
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

    await page.goto('/auth/forgot-password');
    await emailField(page).fill(EMAIL_ADDRESS);
    await sendLinkButton(page).click();

    await expect(page.getByRole('alert')).toHaveText(
      'Troppi tentativi. Riprova tra qualche minuto',
    );
  });
});

test.describe('Update password flow', () => {
  test('shows form when user is authenticated', async ({ page }) => {
    await mockBackend(page);
    await page.goto('/auth/update-password');

    await expect(page.getByRole('heading', { level: 1, name: 'Nuova password' })).toBeVisible();
    await expect(newPasswordField(page)).toBeVisible();
    await expect(confirmPasswordField(page)).toBeVisible();
    await expect(updatePasswordButton(page)).toBeVisible();
  });

  test('mismatched passwords say so in Italian', async ({ page }) => {
    await mockBackend(page);
    await page.goto('/auth/update-password');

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
    await page.goto('/auth/update-password');

    await newPasswordField(page).fill(NEW_PASSWORD);
    await confirmPasswordField(page).fill(NEW_PASSWORD);
    await updatePasswordButton(page).click();

    await expect(mainContent(page).getByText('Password aggiornata')).toBeVisible();
    await page.waitForURL('/');
  });

  test('says there is no recovery session when visited signed out', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto('/auth/update-password');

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
      await expect(chatLink(page)).toBeVisible();
      await page.goto(path);

      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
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
    await expect(page).toHaveURL('/login');
    expect(await storedSession(page)).toBeNull();
    await googleButton(page).click();

    await expect(chatLink(page)).toBeVisible();
    expect(await storedSession(page)).not.toBeNull();
  });

  test('a request refused for an old token is sent again with a new one', async ({ page }) => {
    await mockBackend(page);
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ headers: CORS, json: RENEWED_SESSION }),
    );
    // Every request with the old token is refused: the app may drop one and send another.
    await page.route(SAVED_REQUEST, (route) =>
      route.request().headers()['authorization'] === `Bearer ${RENEWED_SESSION.access_token}`
        ? route.fallback()
        : route.fulfill(UNAUTHORIZED),
    );

    await page.goto('/saved');

    await expect(page.getByText(SAVED_ITEMS[0].name)).toBeVisible();
  });

  test('one that cannot be refreshed ends on the sign-in screen', async ({ page }) => {
    await mockBackend(page);
    await page.route(REFRESH_REQUEST, (route) =>
      route.fulfill({ status: BAD_REQUEST, headers: CORS, json: { error: 'invalid_grant' } }),
    );
    await page.route(ANY_API_REQUEST, (route) => route.fulfill(UNAUTHORIZED));

    await page.goto('/saved');

    await expect(page).toHaveURL(/\/login/);
    await expect(googleButton(page)).toBeVisible();
  });
});
