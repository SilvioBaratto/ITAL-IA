import { expect, test, type Page } from '@playwright/test';
import {
  askToDeleteAccount,
  confirmDeletionButton,
  emailField,
  FORGOT_PASSWORD_PATH,
  PROFILE_PATH,
  RECOVER_REQUEST,
  SENDING_LINK_LABEL,
  sendLinkButton,
} from './support/app-elements';
import { resolveStyle } from './support/measures';
import { mockBackend } from './support/mock-backend';
import { openShell } from './support/open-app';

/** How much of its colour a disabled control keeps. */
const DISABLED_OPACITY = '40%';
const SCHEMES = [
  {
    theme: 'light',
    primary: 'rgb(176, 78, 49)',
    error: 'rgb(220, 38, 38)',
    surface: 'rgb(250, 248, 245)',
    brand: 'rgb(196, 93, 62)',
  },
  {
    theme: 'dark',
    primary: 'rgb(212, 115, 90)',
    error: 'rgb(248, 113, 113)',
    surface: 'rgb(26, 22, 20)',
    brand: 'rgb(212, 115, 90)',
  },
] as const;

const BAR_COLOURS = { light: '#c45d3e', dark: '#d4735a' };

const barColour = (page: Page) => page.locator('meta[name="theme-color"]');

const faded = (page: Page, color: string) =>
  resolveStyle(
    page,
    `color-mix(in srgb, ${color} ${DISABLED_OPACITY}, transparent)`,
    'background-color',
  );

for (const { theme, primary, error, surface, brand } of SCHEMES) {
  test(`a disabled filled button is faded ${theme} terracotta, a busy one is not`, async ({
    page,
  }) => {
    await mockBackend(page, { theme, signedIn: false });
    // Never answered, so that the button stays busy.
    await page.route(RECOVER_REQUEST, () => undefined);
    await page.goto(FORGOT_PASSWORD_PATH);
    const submit = sendLinkButton(page);
    const fadedLabel = await resolveStyle(
      page,
      `color-mix(in srgb, var(--mat-sys-on-primary) ${DISABLED_OPACITY}, var(--mat-sys-surface))`,
    );

    await expect(submit).toBeDisabled();
    await expect(submit).toHaveCSS('background-color', await faded(page, primary));
    await expect(submit).toHaveCSS('color', fadedLabel);
    await emailField(page).fill('nome@esempio.it');
    await expect(submit).toHaveCSS('background-color', primary);
    await submit.click();

    await expect(submit).toHaveAccessibleName(SENDING_LINK_LABEL);
    await expect(submit).toHaveCSS('background-color', primary);
  });

  test(`a spinner turns at its own pace under reduced motion in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockBackend(page, { theme, signedIn: false });
    // Never answered, so that the spinner stays.
    await page.route(RECOVER_REQUEST, () => undefined);
    await page.goto(FORGOT_PASSWORD_PATH);
    await emailField(page).fill('nome@esempio.it');

    await sendLinkButton(page).click();

    const turning = page.locator('.mdc-circular-progress__indeterminate-container');
    await expect
      .poll(() =>
        turning.evaluate((element) => parseFloat(getComputedStyle(element).animationDuration)),
      )
      .toBeGreaterThan(1);
  });

  test(`the browser bar takes the brand colour in ${theme}`, async ({ page }) => {
    await mockBackend(page, { theme });
    await page.goto('/');

    await expect(barColour(page)).toHaveAttribute('content', BAR_COLOURS[theme]);
  });

  test(`a browser that blocks storage still opens in ${theme}`, async ({ page }) => {
    await mockBackend(page, { theme, signedIn: false });
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      }),
    );

    await page.goto(FORGOT_PASSWORD_PATH);

    await expect(emailField(page)).toBeVisible();
    await expect(barColour(page)).toHaveAttribute('content', BAR_COLOURS[theme]);
  });

  test(`a disabled button with its own colour fades that colour in ${theme}`, async ({ page }) => {
    await openShell(page, { theme, path: PROFILE_PATH });
    await askToDeleteAccount(page);
    const confirm = confirmDeletionButton(page);
    await expect(confirm).toHaveCSS('background-color', error);

    await confirm.evaluate((button) => button.setAttribute('disabled', ''));

    await expect(confirm).toHaveCSS('background-color', await faded(page, error));
  });

  test(`tokens carry the brand in ${theme}`, async ({ page }) => {
    await mockBackend(page, { theme });
    await page.goto('/');

    expect(await resolveStyle(page, 'var(--mat-sys-primary)')).toBe(primary);
    expect(await resolveStyle(page, 'var(--mat-sys-surface)', 'background-color')).toBe(surface);
    expect(await resolveStyle(page, 'var(--app-brand)')).toBe(brand);
    expect(await resolveStyle(page, 'var(--mat-sys-body-large)', 'font')).toContain('17px');
  });
}
