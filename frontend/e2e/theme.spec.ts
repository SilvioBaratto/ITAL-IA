import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accountEmail,
  accountMenuButton,
  addressText,
  answerLink,
  askAQuestion,
  composer,
  confirmation,
  confirmDeletionButton,
  contrastOf,
  deleteAccountButton,
  dialogContainer,
  emailField,
  firstSavedPlace,
  FORGOT_PASSWORD_PATH,
  headings,
  HOME_REGION,
  icons,
  mainContent,
  mainNavigation,
  mapLink,
  navigationForm,
  newChatButton,
  notFoundHeading,
  OTHER_REGION,
  pageHeading,
  PHONE_HEIGHT,
  picker,
  placePage,
  RECOVER_REQUEST,
  REGION_PATH,
  regionButton,
  regionName,
  regionOption,
  sendLinkButton,
  smallText,
  sourceNumber,
  spacedText,
  subsectionHeadings,
} from './support/app-elements';
import { mockBackend } from './support/mock-backend';
import { POIS, SAVED_ITEMS } from './support/mock-data';

const PHONE = 390;
const MEDIUM = 700;
const DESKTOP = 1440;
const EXPANDED_MIN_WIDTH = 840;
const LAPTOP = 1024;
const SMALL_TEXT_RATIO = 4.5;
/** How far a 40px button answers beyond each of its edges. */
const TAP_OVERHANG_PX = 4;
/** The room that two such buttons need between them. */
const MIN_BUTTON_GAP_PX = 2 * TAP_OVERHANG_PX;
/** Just inside the composer's pill, above and below the line of text. */
const PILL_EDGE_INSET_PX = 2;
/** A share of the pill's width that is still over the field, clear of the send button. */
const OVER_THE_FIELD = 0.25;
const FOCUS_TIMEOUT_MS = 1000;
const TAP_RETRY_TIMEOUT_MS = 5000;

const cardActions = (page: Page) => page.locator('mat-card-actions').first();

async function openDeleteConfirmation(page: Page): Promise<void> {
  await page.goto('/profile');
  // The shell moves focus to the page shortly after it loads, which would pull it out of a dialog.
  await expect(mainContent(page)).toBeFocused();
  await deleteAccountButton(page).click();
  await expect(confirmation(page)).toBeVisible();
}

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
    const submit = sendLinkButton(page);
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
    await openDeleteConfirmation(page);
    const confirm = confirmDeletionButton(page);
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

test.describe('the look carried over to Material', () => {
  test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

  async function openAt(page: Page, width: number, path: string): Promise<void> {
    await mockBackend(page);
    await page.setViewportSize({ width, height: PHONE_HEIGHT });
    await page.goto(path);
  }

  for (const [width, size] of [
    [PHONE, '32px'],
    [DESKTOP, '36px'],
  ] as const) {
    test(`the title of a region is ${size} at ${width}px`, async ({ page }) => {
      await openAt(page, width, REGION_PATH);

      await expect(pageHeading(page, HOME_REGION)).toHaveCSS('font-size', size);
    });
  }

  // Beside the side navigation a third column would leave the cards too narrow to read.
  for (const [width, columns] of [
    [PHONE, 1],
    [EXPANDED_MIN_WIDTH, 2],
    [LAPTOP, 3],
    [DESKTOP, 3],
  ]) {
    test(`a region lists ${columns} places a row at ${width}px`, async ({ page }) => {
      await openAt(page, width, REGION_PATH);
      const grid = page.locator('.places').first();
      await expect(grid).toBeVisible();

      await expect
        .poll(() =>
          grid.evaluate(
            (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length,
          ),
        )
        .toBe(columns);
    });
  }

  test('the title of the missing page is 36px', async ({ page }) => {
    await openAt(page, PHONE, '/pagina-inesistente');

    await expect(notFoundHeading(page)).toHaveCSS('font-size', '36px');
  });

  test('a form sets its text without letter spacing', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto(FORGOT_PASSWORD_PATH);
    await expect(emailField(page)).toBeVisible();

    expect(await spacedText(page)).toEqual([]);
  });

  test('no text of an answer is set below 11px', async ({ page }) => {
    await openAt(page, PHONE, '/');

    await askAQuestion(page);

    expect(await smallText(page)).toEqual([]);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`the brand colour stays readable on its own tint in ${theme}`, async ({ page }) => {
      await mockBackend(page, { theme });
      await page.setViewportSize({ width: DESKTOP, height: PHONE_HEIGHT });
      const readable = (words: Locator) =>
        expect.poll(() => contrastOf(words)).toBeGreaterThanOrEqual(SMALL_TEXT_RATIO);

      await page.goto('/');
      await askAQuestion(page);
      await readable(sourceNumber(page));
      await readable(answerLink(page));
      await answerLink(page).hover();
      await readable(answerLink(page));

      await page.goto('/saved');
      await readable(page.locator('app-saved-category-badge.is-restaurant').first());

      await page.goto(`${REGION_PATH}/${POIS[0].id}`);
      await readable(placePage(page).locator('.badge'));
    });
  }

  test('a tap at the top or bottom edge of the composer reaches its field', async ({ page }) => {
    await openAt(page, PHONE, '/');
    await expect(mainContent(page)).toBeFocused();
    const pill = (await page.getByRole('form', { name: 'Invia un messaggio' }).boundingBox())!;

    // Tried again as a whole: the shell's late move of the focus can follow the first tap.
    const x = pill.x + pill.width * OVER_THE_FIELD;
    for (const y of [pill.y + PILL_EDGE_INSET_PX, pill.y + pill.height - PILL_EDGE_INSET_PX]) {
      await expect(async () => {
        await composer(page).blur();
        await page.mouse.click(x, y);

        await expect(composer(page)).toBeFocused({ timeout: FOCUS_TIMEOUT_MS });
      }).toPass({ timeout: TAP_RETRY_TIMEOUT_MS });
    }
  });

  test('the buttons at the end of the top bar each have 48px of their own', async ({ page }) => {
    await openAt(page, PHONE, '/');

    const newChat = (await newChatButton(page).boundingBox())!;
    const account = (await accountMenuButton(page).boundingBox())!;

    expect(account.x - (newChat.x + newChat.width)).toBeGreaterThanOrEqual(MIN_BUTTON_GAP_PX);
  });

  test('the region sheet keeps its text sizes and spacing', async ({ page }) => {
    await openAt(page, PHONE, '/');

    await regionButton(page).click();

    const title = headings(picker(page));
    await expect(title).toHaveCSS('font-size', '17px');
    await expect(title).toHaveCSS('font-weight', '700');
    const name = regionName(regionOption(page, OTHER_REGION), OTHER_REGION);
    await expect(name).toHaveCSS('font-size', '15px');
    expect(await spacedText(page)).toEqual([]);
  });

  test('the account page and its confirmation keep their weights', async ({ page }) => {
    await mockBackend(page);

    await openDeleteConfirmation(page);

    await expect(headings(confirmation(page))).toHaveCSS('font-weight', '700');
    await expect(accountEmail(page)).toHaveCSS('font-weight', '500');
    expect(await spacedText(page)).toEqual([]);
  });

  for (const [width, avatar] of [
    [PHONE, (page: Page) => accountMenuButton(page).locator('.top-bar-avatar')],
    [MEDIUM, (page: Page) => navigationForm(page, 'nav-rail').locator('.rail-avatar')],
  ] as const) {
    test(`the initials sit in a 36px circle at ${width}px`, async ({ page }) => {
      await openAt(page, width, '/');

      await expect(avatar(page)).toHaveCSS('width', '36px');
      await expect(avatar(page)).toHaveCSS('font-size', '13px');
    });
  }

  test('a saved card keeps its tinted actions and small print', async ({ page }) => {
    await openAt(page, DESKTOP, '/saved');
    const tint = await resolveStyle(
      page,
      'color-mix(in srgb, var(--mat-sys-surface-container-highest) 50%, transparent)',
      'background-color',
    );

    await expect(cardActions(page)).toHaveCSS('background-color', tint);
    const map = mapLink(cardActions(page), SAVED_ITEMS[0].name);
    await expect(map).toHaveCSS('font-size', '13px');
    await expect(addressText(page, SAVED_ITEMS[0])).toHaveCSS('font-weight', '400');
  });

  test('icons are drawn as thin as before', async ({ page }) => {
    await openAt(page, PHONE, '/saved');

    for (const icon of [mainNavigation(page), cardActions(page)]) {
      await expect(icons(icon).first()).toHaveAttribute('stroke-width', '1.5');
    }
  });

  test('the saved detail has semibold block titles over a blurred page', async ({ page }) => {
    await openAt(page, DESKTOP, '/saved');
    await expect(mainContent(page)).toBeFocused();

    // The card's button lies over its name, so the click that lands there opens the detail.
    await firstSavedPlace(page).click({ force: true });

    const blockTitle = subsectionHeadings(dialogContainer(page)).first();
    await expect(blockTitle).toHaveCSS('font-weight', '600');
    await expect(page.locator('.cdk-overlay-backdrop')).toHaveCSS('backdrop-filter', 'blur(8px)');
  });
});
