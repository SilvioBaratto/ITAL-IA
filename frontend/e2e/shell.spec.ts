import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockBackend } from './support/mock-backend';
import { CHAT_ANSWER, POIS, SAVED_ITEMS } from './support/mock-data';

const MEDIUM_MIN_WIDTH = 600;
const EXPANDED_MIN_WIDTH = 840;
const LINES_PAST_THE_COMPOSER_LIMIT = 12;
const PHONE = 390;
const SMALL_PHONE = 360;
const MEDIUM = 700;
const EXPANDED = 1024;
const HEIGHT = 844;
const LANDSCAPE_PHONE_HEIGHT = 360;
const COMPOSER_LINE_HEIGHT = 24;
const COMPOSER_MAX_HEIGHT = 168;
const NOTICE_MAX_GAP = 128;
/** Below this width fields hold the size that keeps iOS from zooming in on them. */
const ZOOM_SAFE_BELOW = 768;
const NAVIGATIONS = ['nav-bar', 'nav-rail', 'sidebar'] as const;
const SAVED_NAME = SAVED_ITEMS[0].name;

test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

const mainContent = (page: Page) => page.locator('#main-content');
const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });
const sendButton = (page: Page) => page.getByRole('button', { name: 'Invia messaggio' });
const notice = (page: Page) => page.locator('.app-toast');
const navigationLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('link', { name });
const regionButton = (page: Page) => page.getByRole('button', { name: /cambia regione/i });
const emptyChat = (page: Page) => page.getByRole('log').getByRole('heading', { name: /^Scopri/ });
const answerSource = (page: Page) => page.getByRole('log').getByText(CHAT_ANSWER.sources[0].title);

async function openAt(page: Page, width: number, path = '/', height = HEIGHT): Promise<void> {
  await mockBackend(page);
  await page.setViewportSize({ width, height });
  await page.goto(path);
  // The shell moves focus to the page shortly after it loads, which would undo an earlier focus.
  await expect(mainContent(page)).toBeFocused();
}

async function askAQuestion(page: Page): Promise<void> {
  await composer(page).fill('Quali vini bianchi mi consigli?');
  await composer(page).press('Enter');
  await expect(answerSource(page)).toBeVisible();
}

async function removeSavedItem(page: Page): Promise<void> {
  await page.getByRole('button', { name: `Rimuovi ${SAVED_NAME} dai salvati` }).click();
  await expect(notice(page)).toBeVisible();
}

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error('Element is not rendered');
  return bounds;
}

const height = (locator: Locator) => async () => (await box(locator)).height;

// Bounded on both sides: a notice is laid out at the top of the window for a moment before its
// overlay is positioned, which would pass a bare "ends above" check.
const restsAbove = (upper: Locator, lower: Locator) => async () => {
  const upperBox = await box(upper);
  const gap = (await box(lower)).y - (upperBox.y + upperBox.height);
  return gap >= 0 && gap <= NOTICE_MAX_GAP;
};

for (const [width, shown] of [
  [MEDIUM_MIN_WIDTH - 1, 'nav-bar'],
  [MEDIUM_MIN_WIDTH, 'nav-rail'],
  [EXPANDED_MIN_WIDTH - 1, 'nav-rail'],
  [EXPANDED_MIN_WIDTH, 'sidebar'],
] as const) {
  test(`only ${shown} at ${width}px`, async ({ page }) => {
    await openAt(page, width);

    await expect(page.getByTestId(shown)).toHaveCount(1);
    for (const other of NAVIGATIONS.filter((id) => id !== shown)) {
      await expect(page.getByTestId(other)).toHaveCount(0);
    }
    await expect(page.getByRole('navigation', { name: 'Navigazione principale' })).toHaveCount(1);
    await expect(composer(page)).toHaveCount(1);
    await expect(composer(page)).toBeVisible();
  });
}

for (const width of [PHONE, MEDIUM, EXPANDED]) {
  test(`new chat from Salvati opens an empty chat at ${width}px`, async ({ page }) => {
    await openAt(page, width);
    await askAQuestion(page);
    await navigationLink(page, 'Salvati').click();
    await expect(page).toHaveURL('/saved');

    await page.getByRole('button', { name: 'Nuova chat' }).click();

    await expect(page).toHaveURL('/');
    await expect(emptyChat(page)).toBeVisible();
  });

  test(`new chat empties the open chat at ${width}px`, async ({ page }) => {
    await openAt(page, width);
    await askAQuestion(page);

    await page.getByRole('button', { name: 'Nuova chat' }).click();

    await expect(emptyChat(page)).toBeVisible();
  });

  test(`the draft survives leaving the chat at ${width}px`, async ({ page }) => {
    await openAt(page, width);
    await composer(page).fill('ciao');

    await navigationLink(page, 'Salvati').click();
    await expect(page).toHaveURL('/saved');
    await navigationLink(page, 'Chat').click();

    await expect(composer(page)).toHaveValue('ciao');
  });

  test(`an undo notice stays clear of the composer at ${width}px`, async ({ page }) => {
    await openAt(page, width, '/saved');
    await removeSavedItem(page);

    await navigationLink(page, 'Chat').click();
    await composer(page).fill('una\nbozza\nsu\npiù\nrighe');

    await expect.poll(restsAbove(notice(page), composer(page))).toBe(true);
    // A click fails if anything, such as the notice's overlay, is in front of its target.
    await composer(page).click();
    await sendButton(page).click();
    await expect(answerSource(page)).toBeVisible();
  });
}

test('opening a place in chat fills the composer without sending', async ({ page }) => {
  const [{ id, name }] = POIS;
  await openAt(page, PHONE, `/italiapedia/friuli-venezia-giulia/${id}`);

  await page.getByRole('button', { name: /Apri in chat/ }).click();

  await expect(composer(page)).toHaveValue(new RegExp(name));
  await expect(emptyChat(page)).toBeVisible();
});

test('a notice drops back down once the chat is left', async ({ page }) => {
  // The notice scales in, so its box only holds still without motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAt(page, PHONE, '/saved');
  await removeSavedItem(page);
  const noticeTop = async () => (await box(notice(page))).y;
  await expect.poll(restsAbove(notice(page), page.getByTestId('nav-bar'))).toBe(true);
  const topOnSaved = await noticeTop();

  await navigationLink(page, 'Chat').click();
  await expect.poll(noticeTop).toBeLessThan(topOnSaved);
  await navigationLink(page, 'Salvati').click();

  await expect.poll(noticeTop).toBe(topOnSaved);
});

test('a notice on a phone clears the bottom navigation on other pages', async ({ page }) => {
  await openAt(page, PHONE, '/saved');
  await removeSavedItem(page);

  await expect.poll(restsAbove(notice(page), page.getByTestId('nav-bar'))).toBe(true);
  // The notice itself must still take clicks, and the navigation under its overlay too.
  await navigationLink(page, 'Italiapedia').click();
  await page.getByRole('button', { name: 'Annulla' }).click();
  await expect(notice(page)).toHaveCount(0);
});

test('the region button opens a sheet on phones and a dialog from 600px', async ({ page }) => {
  await openAt(page, PHONE);
  const sheet = page.locator('mat-bottom-sheet-container');
  const dialog = page.locator('mat-dialog-container');

  await regionButton(page).click();
  await expect(sheet).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  for (const width of [MEDIUM_MIN_WIDTH, EXPANDED_MIN_WIDTH]) {
    await page.setViewportSize({ width, height: HEIGHT });
    await regionButton(page).click();
    await expect(dialog).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('widening from phone with the picker open leaves the page usable', async ({ page }) => {
  await openAt(page, PHONE);
  await regionButton(page).click();
  await expect(page.locator('mat-bottom-sheet-container')).toBeVisible();

  await page.setViewportSize({ width: EXPANDED, height: HEIGHT });
  await page.keyboard.press('Escape');

  await expect(page.locator('mat-bottom-sheet-container')).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/cdk-global-scrollblock/);
  await navigationLink(page, 'Salvati').click();
  await expect(page).toHaveURL('/saved');
});

test('signing out closes an undo notice', async ({ page }) => {
  await openAt(page, EXPANDED, '/saved');
  await removeSavedItem(page);

  await page.getByRole('button', { name: 'Esci' }).click();

  await expect(page).toHaveURL('/login');
  await expect(notice(page)).toHaveCount(0);
});

test('the phone account menu offers profile, position, theme and sign out', async ({ page }) => {
  await openAt(page, PHONE);

  await page.getByRole('button', { name: 'Menu account' }).click();

  await expect(page.getByRole('menuitem')).toHaveText([
    'Profilo',
    'Usa la mia posizione',
    'Tema: come il sistema',
    'Esci',
  ]);
  await page.getByRole('menuitem', { name: 'Esci' }).click();
  await expect(page).toHaveURL('/login');
});

test('the rail offers new chat, region, position, theme and profile', async ({ page }) => {
  await openAt(page, MEDIUM);
  const rail = page.getByTestId('nav-rail');

  for (const name of [/Nuova chat/, /cambia regione/i, /Usa la mia posizione/, /^Tema:/]) {
    await expect(rail.getByRole('button', { name })).toBeVisible();
  }
  await rail.getByRole('link', { name: 'Profilo' }).click();
  await expect(page).toHaveURL('/profile');
});

for (const [width, form] of [
  [MEDIUM, 'nav-rail'],
  [EXPANDED, 'sidebar'],
] as const) {
  test(`the ${form} opens the theme choices`, async ({ page }) => {
    await openAt(page, width);
    const control = page.getByTestId(form).getByRole('button', { name: 'Tema: come il sistema' });

    await control.click();
    await page.getByRole('menuitemradio', { name: 'Scuro' }).click();

    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await expect(page.getByTestId(form).getByRole('button', { name: 'Tema: scuro' })).toBeVisible();
  });
}

test('the position control is hidden when location is denied', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.permissions.query = async () =>
      Object.assign(new EventTarget(), { state: 'denied' }) as PermissionStatus;
  });
  await openAt(page, EXPANDED);
  const position = page.getByRole('button', { name: /posizione/i });

  await expect(page.getByTestId('sidebar')).toBeVisible();
  await expect(position).toHaveCount(0);
  await page.setViewportSize({ width: MEDIUM, height: HEIGHT });
  await expect(page.getByTestId('nav-rail')).toBeVisible();
  await expect(position).toHaveCount(0);
  await page.setViewportSize({ width: PHONE, height: HEIGHT });
  await page.getByRole('button', { name: 'Menu account' }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
});

test('the skip link moves focus to the main content without reloading', async ({ page }) => {
  await openAt(page, EXPANDED, '/saved');
  await expect(page.getByText(SAVED_NAME)).toBeVisible();
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  const skipLink = page.getByRole('link', { name: 'Vai al contenuto' });
  await skipLink.focus();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');

  await expect(mainContent(page)).toBeFocused();
  await expect(page).toHaveURL('/saved');
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
});

test('announces the page that was opened', async ({ page }) => {
  await openAt(page, EXPANDED);
  await expect(page).toHaveTitle('Chat');

  await navigationLink(page, 'Salvati').click();

  await expect(page.getByText('Pagina: Salvati')).toHaveCount(1);
  await expect(mainContent(page)).toBeFocused();
});

for (const width of [MEDIUM, EXPANDED]) {
  test(`Escape leaves the side navigation in place at ${width}px`, async ({ page }) => {
    await openAt(page, width);
    const profile = page.getByRole('link', { name: 'Profilo' });
    await profile.focus();

    await page.keyboard.press('Escape');

    await expect(profile).toBeVisible();
  });
}

test('a short window keeps every rail control reachable', async ({ page }) => {
  await openAt(page, MEDIUM, '/', LANDSCAPE_PHONE_HEIGHT);
  const profile = page.getByRole('link', { name: 'Profilo' });

  await profile.focus();

  await expect(profile).toBeInViewport();
});

test('Enter sends and Shift+Enter adds a line', async ({ page }) => {
  await openAt(page, PHONE);
  await composer(page).fill('prima riga');

  await composer(page).press('Shift+Enter');
  await composer(page).pressSequentially('seconda riga');

  await expect(composer(page)).toHaveValue('prima riga\nseconda riga');
  await expect(emptyChat(page)).toBeVisible();
  await composer(page).press('Enter');
  await expect(composer(page)).toHaveValue('');
  await expect(answerSource(page)).toBeVisible();
});

for (const [width, fontSize] of [
  [ZOOM_SAFE_BELOW - 1, '16px'],
  [ZOOM_SAFE_BELOW, '17px'],
] as const) {
  test(`fields are set in ${fontSize} at ${width}px`, async ({ page }) => {
    await openAt(page, width);
    await expect(composer(page)).toHaveCSS('font-size', fontSize);

    await page.goto('/auth/update-password');

    await expect(page.getByLabel('Nuova password')).toHaveCSS('font-size', fontSize);
  });
}

test('the composer grows with its text up to its limit and shrinks back', async ({ page }) => {
  await openAt(page, PHONE);
  await expect.poll(height(composer(page))).toBe(COMPOSER_LINE_HEIGHT);

  await composer(page).fill(
    Array.from({ length: LINES_PAST_THE_COMPOSER_LIMIT }, (_, line) => `riga ${line}`).join('\n'),
  );
  await expect.poll(height(composer(page))).toBe(COMPOSER_MAX_HEIGHT);

  await sendButton(page).click();
  await expect.poll(height(composer(page))).toBe(COMPOSER_LINE_HEIGHT);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`an empty composer is one line high on a small phone, motion ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await openAt(page, SMALL_PHONE);

    await expect.poll(height(composer(page))).toBe(COMPOSER_LINE_HEIGHT);
  });
}
