import { expect, test, type Page } from '@playwright/test';
import {
  emailField,
  FORGOT_PASSWORD_PATH,
  mainLandmark,
  RECOVER_REQUEST,
} from './support/app-elements';
import { mockBackend } from './support/mock-backend';

// Reading a token back through a real property makes the browser resolve `light-dark()`.
const resolveStyle = (page: Page, declared: string, property = 'color') =>
  page.evaluate(
    ([value, name]) => {
      const element = document.body.appendChild(document.createElement('div'));
      element.style.setProperty(name, value);
      const computed = getComputedStyle(element).getPropertyValue(name);
      element.remove();
      return computed;
    },
    [declared, property] as const,
  );

const faded = (page: Page, color: string) =>
  resolveStyle(page, `color-mix(in srgb, ${color} 40%, transparent)`, 'background-color');

for (const [theme, primary, error] of [
  ['light', 'rgb(176, 78, 49)', 'rgb(220, 38, 38)'],
  ['dark', 'rgb(212, 115, 90)', 'rgb(248, 113, 113)'],
] as const) {
  test(`a disabled filled button is faded ${theme} terracotta, a busy one is not`, async ({
    page,
  }) => {
    await mockBackend(page, { theme, signedIn: false });
    // Never answered, so that the button stays busy.
    await page.route(RECOVER_REQUEST, () => undefined);
    await page.goto(FORGOT_PASSWORD_PATH);
    const submit = mainLandmark(page).locator('button[type="submit"]');
    const fadedLabel = await resolveStyle(
      page,
      'color-mix(in srgb, var(--mat-sys-on-primary) 40%, var(--mat-sys-surface))',
    );

    await expect(submit).toBeDisabled();
    await expect(submit).toHaveCSS('background-color', await faded(page, primary));
    await expect(submit).toHaveCSS('color', fadedLabel);
    await emailField(page).fill('nome@esempio.it');
    await expect(submit).toHaveCSS('background-color', primary);
    await submit.click();

    await expect(submit).toHaveAccessibleName('Invio in corso…');
    await expect(submit).toHaveCSS('background-color', primary);
  });

  test(`a disabled button with its own colour fades that colour in ${theme}`, async ({ page }) => {
    await mockBackend(page, { theme });
    await page.goto('/profile');
    await mainLandmark(page).getByRole('button', { name: 'Elimina' }).click();
    const confirm = page.getByRole('alertdialog').locator('.confirm-button');
    await expect(confirm).toHaveCSS('background-color', error);

    await confirm.evaluate((button) => button.setAttribute('disabled', ''));

    await expect(confirm).toHaveCSS('background-color', await faded(page, error));
  });
}

for (const [theme, primary, surface, brand] of [
  ['light', 'rgb(176, 78, 49)', 'rgb(250, 248, 245)', 'rgb(196, 93, 62)'],
  ['dark', 'rgb(212, 115, 90)', 'rgb(26, 22, 20)', 'rgb(212, 115, 90)'],
] as const) {
  test(`tokens carry the brand in ${theme}`, async ({ page }) => {
    await mockBackend(page, { theme });
    await page.goto('/');

    expect(await resolveStyle(page, 'var(--mat-sys-primary)')).toBe(primary);
    expect(await resolveStyle(page, 'var(--mat-sys-surface)', 'background-color')).toBe(surface);
    expect(await resolveStyle(page, 'var(--app-brand)')).toBe(brand);
    expect(await resolveStyle(page, 'var(--mat-sys-body-large)', 'font')).toContain('17px');
  });
}
