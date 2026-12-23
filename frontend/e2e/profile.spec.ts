import { expect, test, type Page } from '@playwright/test';
import {
  accountEmail,
  askToDeleteAccount,
  confirmation,
  confirmDeletionButton,
  DELETE_ACCOUNT_REQUEST,
  deleteAccountButton,
  dialogContainer,
  LOGIN_PATH,
  LOGIN_URL,
  mainContent,
  mainLandmark,
  notFoundHeading,
  OVERLAY_DISMISSALS,
  pageError,
  pageHeading,
  PROFILE_PATH,
  SETTLE_MS,
  SIGN_OUT_REQUEST,
  signOutButton,
  undoOrCancelButton,
  UNKNOWN_PATH,
} from './support/app-elements';
import { mockBackend, type RecordedRequest } from './support/mock-backend';
import { SAVED_ITEMS } from './support/mock-data';
import { openShell } from './support/open-app';
import { heldAnswer, serverRefusal } from './support/spec-replies';
import { NAVIGATION_WIDTHS, SMALL_PHONE_WIDTH } from './support/viewports';

const profileHeading = (page: Page) => pageHeading(page, 'Profilo');
const accountCard = (page: Page) => page.getByRole('region', { name: 'Account' });
const activityCard = (page: Page) => page.getByRole('region', { name: 'Attività' });
const pageSignOutButton = (page: Page) => signOutButton(mainContent(page));
const busyDeleteButton = (page: Page) =>
  mainContent(page).getByRole('button', { name: 'Eliminazione in corso…' });
const cancelButton = (page: Page) => undoOrCancelButton(confirmation(page));
const homeLink = (page: Page) => page.getByRole('link', { name: 'Torna alla home' });

const deletions = (requests: RecordedRequest[]) =>
  requests.filter(({ method, path }) => method === 'DELETE' && path === 'auth/account');

const openProfile = (page: Page, width?: number) => openShell(page, { path: PROFILE_PATH, width });

async function confirmDeletion(page: Page): Promise<void> {
  await askToDeleteAccount(page);
  await confirmDeletionButton(page).click();
}

test.describe('Profile', () => {
  for (const width of NAVIGATION_WIDTHS) {
    test(`the profile heading shows at ${width}px`, async ({ page }) => {
      await openProfile(page, width);

      await expect(profileHeading(page)).toBeVisible();
      await expect(pageHeading(page)).toHaveCount(1);
      await expect(mainLandmark(page)).toHaveCount(1);
    });
  }

  test('shows the account and how much is saved', async ({ page }) => {
    await openProfile(page);

    await expect(accountEmail(accountCard(page))).toBeVisible();
    await expect(accountCard(page).getByText('Google')).toBeVisible();
    await expect(accountCard(page).getByText('gennaio 2026')).toBeVisible();
    await expect(
      activityCard(page).getByText(String(SAVED_ITEMS.length), { exact: true }),
    ).toBeVisible();
  });

  test('cancelling account deletion sends nothing', async ({ page }) => {
    const { requests } = await openProfile(page);

    await deleteAccountButton(page).click();

    await expect(confirmation(page)).toHaveAccessibleName("Eliminare l'account?");
    await expect(confirmation(page)).toHaveAccessibleDescription(/Questa azione è irreversibile/);
    await expect(cancelButton(page)).toBeFocused();
    await cancelButton(page).click();
    await expect(confirmation(page)).toHaveCount(0);
    await expect(deleteAccountButton(page)).toBeFocused();
    await expect(deleteAccountButton(page)).toBeEnabled();
    expect(deletions(requests)).toHaveLength(0);
  });

  for (const { gesture, dismiss } of OVERLAY_DISMISSALS) {
    test(`${gesture} dismisses the confirmation without deleting`, async ({ page }) => {
      const { requests } = await openProfile(page);
      await askToDeleteAccount(page);

      await dismiss(page);

      await expect(confirmation(page)).toHaveCount(0);
      await expect(deleteAccountButton(page)).toBeEnabled();
      expect(deletions(requests)).toHaveLength(0);
    });
  }

  test('the confirmation keeps clear of the edges of a small phone', async ({ page }) => {
    await openProfile(page, SMALL_PHONE_WIDTH);

    await askToDeleteAccount(page);

    // The pane rather than the dialog in it, which is still scaling up.
    const pane = await page.locator('.cdk-overlay-pane').boundingBox();
    expect(pane!.x).toBeGreaterThan(0);
    expect(pane!.x + pane!.width).toBeLessThan(SMALL_PHONE_WIDTH);
  });

  test('confirming deletes the account', async ({ page }) => {
    const { requests } = await openProfile(page);

    await confirmDeletion(page);

    await expect(page).toHaveURL(LOGIN_PATH);
    expect(deletions(requests)).toHaveLength(1);
  });

  test('a deletion in progress cannot be started again', async ({ page }) => {
    const { requests } = await openProfile(page);
    const answer = heldAnswer();
    await page.route(DELETE_ACCOUNT_REQUEST, async (route) => {
      await answer.released;
      await route.fallback();
    });

    await confirmDeletion(page);
    await expect(busyDeleteButton(page)).toBeDisabled();
    // Forced, because Playwright itself refuses to click a button marked as disabled.
    await busyDeleteButton(page).click({ force: true });

    answer.release();
    await expect(page).toHaveURL(LOGIN_PATH);
    // Checked only now: a dialog outlives this redirect, while one still opening would not be
    // counted yet.
    await expect(confirmation(page)).toHaveCount(0);
    expect(deletions(requests)).toHaveLength(1);
  });

  test('two quick presses of Enter ask for one confirmation', async ({ page }) => {
    await openProfile(page);
    await deleteAccountButton(page).focus();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');

    await expect(confirmation(page)).toBeVisible();
    await page.waitForTimeout(SETTLE_MS);
    // By element: a dialog under another is hidden from the accessibility tree.
    await expect(dialogContainer(page)).toHaveCount(1);
  });

  test('a failed deletion says so and can be tried again', async ({ page }) => {
    await openProfile(page);
    await page.route(DELETE_ACCOUNT_REQUEST, (route) =>
      route.fulfill(serverRefusal('Failed to delete account')),
    );

    await confirmDeletion(page);

    await expect(pageError(page)).toHaveText("Impossibile eliminare l'account");
    await expect(page).toHaveURL(PROFILE_PATH);
    await expect(deleteAccountButton(page)).toBeEnabled();

    await page.unroute(DELETE_ACCOUNT_REQUEST);
    await confirmDeletion(page);
    await expect(page).toHaveURL(LOGIN_PATH);
  });

  test('signing out leaves for the login page', async ({ page }) => {
    await openProfile(page);

    await pageSignOutButton(page).click();

    await expect(page).toHaveURL(LOGIN_PATH);
  });

  test('signing out leaves for the login page when the server refuses', async ({ page }) => {
    await openProfile(page);
    await page.route(SIGN_OUT_REQUEST, (route) => route.fulfill(serverRefusal('Sign-out failed')));

    await pageSignOutButton(page).click();

    await expect(page).toHaveURL(LOGIN_PATH);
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

    await expect(page).toHaveURL(LOGIN_URL);
  });
});
