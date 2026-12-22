import { expect, test, type Page } from '@playwright/test';
import { mockBackend, type RecordedRequest } from './support/mock-backend';
import { FAKE_USER, SAVED_ITEMS } from './support/mock-data';

const HEADING_WIDTHS = [390, 700, 1440];
const SMALL_PHONE = 360;
const HEIGHT = 844;
const SERVER_ERROR = 500;
const DELETE_ACCOUNT_URL = /\/api\/v1\/auth\/account$/;
const SIGN_OUT_URL = /\/auth\/v1\/logout/;
const UNKNOWN_PATH = '/pagina-inesistente';
const DISMISSALS = [
  { gesture: 'Escape', dismiss: (page: Page) => page.keyboard.press('Escape') },
  // The top corner is backdrop at every width.
  { gesture: 'a click outside', dismiss: (page: Page) => page.mouse.click(1, 1) },
];

const content = (page: Page) => page.locator('#main-content');
const profileHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Profilo' });
const notFoundHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Pagina non trovata' });
const accountCard = (page: Page) => page.getByRole('region', { name: 'Account' });
const activityCard = (page: Page) => page.getByRole('region', { name: 'Attività' });
const signOutButton = (page: Page) => content(page).getByRole('button', { name: 'Esci' });
const deleteButton = (page: Page) =>
  content(page).getByRole('button', { name: 'Elimina', exact: true });
const busyDeleteButton = (page: Page) =>
  content(page).getByRole('button', { name: 'Eliminazione in corso…' });
const deletionError = (page: Page) => content(page).getByRole('alert');
const confirmation = (page: Page) => page.getByRole('alertdialog');
const cancelButton = (page: Page) => confirmation(page).getByRole('button', { name: 'Annulla' });
const confirmButton = (page: Page) =>
  confirmation(page).getByRole('button', { name: 'Elimina account' });
const homeLink = (page: Page) => page.getByRole('link', { name: 'Torna alla home' });

const deletions = (requests: RecordedRequest[]) =>
  requests.filter(({ method, path }) => method === 'DELETE' && path === 'auth/account');

const serverRefusal = (message: string) => ({
  status: SERVER_ERROR,
  contentType: 'application/json',
  headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify({ message }),
});

async function openProfile(page: Page) {
  const backend = await mockBackend(page);
  await page.goto('/profile');
  // The shell moves focus to the page shortly after it loads, which would pull it out of a dialog.
  await expect(content(page)).toBeFocused();
  return backend;
}

async function confirmDeletion(page: Page): Promise<void> {
  await deleteButton(page).click();
  await confirmButton(page).click();
}

test.describe('Profile', () => {
  for (const width of HEADING_WIDTHS) {
    test(`the profile heading shows at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await openProfile(page);

      await expect(profileHeading(page)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('main')).toHaveCount(1);
    });
  }

  test('shows the account and how much is saved', async ({ page }) => {
    await openProfile(page);

    await expect(accountCard(page).getByText(FAKE_USER.email)).toBeVisible();
    await expect(accountCard(page).getByText('Google')).toBeVisible();
    await expect(accountCard(page).getByText('gennaio 2026')).toBeVisible();
    await expect(
      activityCard(page).getByText(String(SAVED_ITEMS.length), { exact: true }),
    ).toBeVisible();
  });

  test('cancelling account deletion sends nothing', async ({ page }) => {
    const { requests } = await openProfile(page);

    await deleteButton(page).click();

    await expect(confirmation(page)).toHaveAccessibleName("Eliminare l'account?");
    await expect(confirmation(page)).toHaveAccessibleDescription(/Questa azione è irreversibile/);
    await expect(cancelButton(page)).toBeFocused();
    await cancelButton(page).click();
    await expect(confirmation(page)).toHaveCount(0);
    await expect(deleteButton(page)).toBeFocused();
    await expect(deleteButton(page)).toBeEnabled();
    expect(deletions(requests)).toHaveLength(0);
  });

  for (const { gesture, dismiss } of DISMISSALS) {
    test(`${gesture} dismisses the confirmation without deleting`, async ({ page }) => {
      const { requests } = await openProfile(page);
      await deleteButton(page).click();
      await expect(confirmation(page)).toBeVisible();

      await dismiss(page);

      await expect(confirmation(page)).toHaveCount(0);
      await expect(deleteButton(page)).toBeEnabled();
      expect(deletions(requests)).toHaveLength(0);
    });
  }

  test('the confirmation keeps clear of the edges of a small phone', async ({ page }) => {
    await page.setViewportSize({ width: SMALL_PHONE, height: HEIGHT });
    await openProfile(page);

    await deleteButton(page).click();

    await expect(confirmation(page)).toBeVisible();
    // The pane rather than the dialog in it, which is still scaling up.
    const pane = await page.locator('.cdk-overlay-pane').boundingBox();
    expect(pane!.x).toBeGreaterThan(0);
    expect(pane!.x + pane!.width).toBeLessThan(SMALL_PHONE);
  });

  test('confirming deletes the account', async ({ page }) => {
    const { requests } = await openProfile(page);

    await confirmDeletion(page);

    await expect(page).toHaveURL('/login');
    expect(deletions(requests)).toHaveLength(1);
  });

  test('a deletion in progress cannot be started again', async ({ page }) => {
    const { requests } = await openProfile(page);
    let releaseAnswer!: () => void;
    const answerReleased = new Promise<void>((resolve) => (releaseAnswer = resolve));
    await page.route(DELETE_ACCOUNT_URL, async (route) => {
      await answerReleased;
      await route.fallback();
    });

    await confirmDeletion(page);
    await expect(busyDeleteButton(page)).toBeDisabled();
    // Forced, because Playwright itself refuses to click a button marked as disabled.
    await busyDeleteButton(page).click({ force: true });

    releaseAnswer();
    await expect(page).toHaveURL('/login');
    // Checked only now: a dialog outlives this redirect, while one still opening would not be
    // counted yet.
    await expect(confirmation(page)).toHaveCount(0);
    expect(deletions(requests)).toHaveLength(1);
  });

  test('a failed deletion says so and can be tried again', async ({ page }) => {
    await openProfile(page);
    await page.route(DELETE_ACCOUNT_URL, (route) =>
      route.fulfill(serverRefusal('Failed to delete account')),
    );

    await confirmDeletion(page);

    await expect(deletionError(page)).toHaveText("Impossibile eliminare l'account");
    await expect(page).toHaveURL('/profile');
    await expect(deleteButton(page)).toBeEnabled();

    await page.unroute(DELETE_ACCOUNT_URL);
    await confirmDeletion(page);
    await expect(page).toHaveURL('/login');
  });

  test('signing out leaves for the login page', async ({ page }) => {
    await openProfile(page);

    await signOutButton(page).click();

    await expect(page).toHaveURL('/login');
  });

  test('signing out leaves for the login page when the server refuses', async ({ page }) => {
    await openProfile(page);
    await page.route(SIGN_OUT_URL, (route) => route.fulfill(serverRefusal('Sign-out failed')));

    await signOutButton(page).click();

    await expect(page).toHaveURL('/login');
  });
});

test.describe('Page not found', () => {
  test('offers the way home', async ({ page }) => {
    await mockBackend(page);
    await page.goto(UNKNOWN_PATH);
    await expect(notFoundHeading(page)).toBeVisible();

    await homeLink(page).click();

    await expect(page).toHaveURL('/');
  });

  test('sends a visitor without a session to sign in', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto(UNKNOWN_PATH);

    await homeLink(page).click();

    await expect(page).toHaveURL(/\/login/);
  });
});
