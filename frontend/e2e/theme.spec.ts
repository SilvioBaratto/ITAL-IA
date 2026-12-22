import { expect, test, type Page } from '@playwright/test';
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
