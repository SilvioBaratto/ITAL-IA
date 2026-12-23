import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accountMenuButton,
  answerSource,
  askAQuestion,
  askInChatButton,
  bottomSheet,
  composer,
  DARK_CLASS,
  dialogContainer,
  documentRoot,
  emptyChat,
  firstSavedPlace,
  inertContent,
  LOGIN_PATH,
  mainContent,
  mainNavigation,
  menuItem,
  navigationForm,
  navigationLink,
  newChatButton,
  newPasswordField,
  notice,
  PHONE_HEIGHT,
  positionControl,
  profileLink,
  REGION_PATH,
  regionButton,
  removeSavedButton,
  sendButton,
  signOutButton,
  SMALL_PHONE,
  themeChoice,
  themeControl,
  undoOrCancelButton,
} from './support/app-elements';
import { mockBackend } from './support/mock-backend';
import { POIS, SAVED_ITEMS } from './support/mock-data';

const MEDIUM_MIN_WIDTH = 600;
const EXPANDED_MIN_WIDTH = 840;
const LINES_PAST_THE_COMPOSER_LIMIT = 12;
const PHONE = 390;
const MEDIUM = 700;
const EXPANDED = 1024;
const LANDSCAPE_PHONE_HEIGHT = 360;
const COMPOSER_LINE_HEIGHT = 24;
const COMPOSER_MAX_HEIGHT = 168;
const NOTICE_MAX_GAP = 128;
/** Below this width fields hold the size that keeps iOS from zooming in on them. */
const ZOOM_SAFE_BELOW = 768;
const NAVIGATIONS = ['nav-bar', 'nav-rail', 'sidebar'] as const;
const SAVED_NAME = SAVED_ITEMS[0].name;

test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

async function openAt(page: Page, width: number, path = '/', height = PHONE_HEIGHT): Promise<void> {
  await mockBackend(page);
  await page.setViewportSize({ width, height });
  await page.goto(path);
  // The shell moves focus to the page shortly after it loads, which would undo an earlier focus.
  await expect(mainContent(page)).toBeFocused();
}

async function removeSavedItem(page: Page): Promise<void> {
  await removeSavedButton(page, SAVED_NAME).click();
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

    await expect(navigationForm(page, shown)).toHaveCount(1);
    for (const other of NAVIGATIONS.filter((id) => id !== shown)) {
      await expect(navigationForm(page, other)).toHaveCount(0);
    }
    await expect(mainNavigation(page)).toHaveCount(1);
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

    await newChatButton(page).click();

    await expect(page).toHaveURL('/');
    await expect(emptyChat(page)).toBeVisible();
  });

  test(`new chat empties the open chat at ${width}px`, async ({ page }) => {
    await openAt(page, width);
    await askAQuestion(page);

    await newChatButton(page).click();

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
  await openAt(page, PHONE, `${REGION_PATH}/${id}`);

  await askInChatButton(page).click();

  await expect(composer(page)).toHaveValue(new RegExp(name));
  await expect(emptyChat(page)).toBeVisible();
});

test('a notice drops back down once the chat is left', async ({ page }) => {
  // The notice scales in, so its box only holds still without motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAt(page, PHONE, '/saved');
  await removeSavedItem(page);
  const noticeTop = async () => (await box(notice(page))).y;
  await expect.poll(restsAbove(notice(page), navigationForm(page, 'nav-bar'))).toBe(true);
  const topOnSaved = await noticeTop();

  await navigationLink(page, 'Chat').click();
  await expect.poll(noticeTop).toBeLessThan(topOnSaved);
  await navigationLink(page, 'Salvati').click();

  await expect.poll(noticeTop).toBe(topOnSaved);
});

test('a notice on a phone clears the bottom navigation on other pages', async ({ page }) => {
  await openAt(page, PHONE, '/saved');
  await removeSavedItem(page);

  await expect.poll(restsAbove(notice(page), navigationForm(page, 'nav-bar'))).toBe(true);
  // The notice itself must still take clicks, and the navigation under its overlay too.
  await navigationLink(page, 'Italiapedia').click();
  await undoOrCancelButton(page).click();
  await expect(notice(page)).toHaveCount(0);
});

test('the region button opens a sheet on phones and a dialog from 600px', async ({ page }) => {
  await openAt(page, PHONE);
  const sheet = bottomSheet(page);
  const dialog = dialogContainer(page);

  await regionButton(page).click();
  await expect(sheet).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  for (const width of [MEDIUM_MIN_WIDTH, EXPANDED_MIN_WIDTH]) {
    await page.setViewportSize({ width, height: PHONE_HEIGHT });
    await regionButton(page).click();
    await expect(dialog).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

for (const { change, from, to, container } of [
  { change: 'widening from phone', from: PHONE, to: EXPANDED, container: bottomSheet },
  { change: 'narrowing to phone', from: EXPANDED, to: PHONE, container: dialogContainer },
]) {
  test(`${change} with the picker open leaves the page usable`, async ({ page }) => {
    await openAt(page, from);
    await regionButton(page).click();
    await expect(container(page)).toBeVisible();

    await page.setViewportSize({ width: to, height: PHONE_HEIGHT });
    await page.keyboard.press('Escape');

    await expect(container(page)).toHaveCount(0);
    await expect(inertContent(page)).toHaveCount(0);
    await expect(documentRoot(page)).not.toHaveClass(/cdk-global-scrollblock/);
    await navigationLink(page, 'Salvati').click();
    await expect(page).toHaveURL('/saved');
  });
}

test('signing out closes an undo notice', async ({ page }) => {
  await openAt(page, EXPANDED, '/saved');
  await removeSavedItem(page);

  await signOutButton(page).click();

  await expect(page).toHaveURL(LOGIN_PATH);
  await expect(notice(page)).toHaveCount(0);
});

test('the phone account menu offers profile, position, theme and sign out', async ({ page }) => {
  await openAt(page, PHONE);

  await accountMenuButton(page).click();

  await expect(menuItem(page)).toHaveText([
    'Profilo',
    'Usa la mia posizione',
    'Tema: come il sistema',
    'Esci',
  ]);
  await menuItem(page, 'Esci').click();
  await expect(page).toHaveURL(LOGIN_PATH);
});

test('the rail offers new chat, region, position, theme and profile', async ({ page }) => {
  await openAt(page, MEDIUM);
  const rail = navigationForm(page, 'nav-rail');

  for (const control of [
    newChatButton(rail),
    regionButton(rail),
    positionControl(rail),
    themeControl(rail, /^Tema:/),
  ]) {
    await expect(control).toBeVisible();
  }
  await profileLink(rail).click();
  await expect(page).toHaveURL('/profile');
});

for (const [width, form] of [
  [MEDIUM, 'nav-rail'],
  [EXPANDED, 'sidebar'],
] as const) {
  test(`the ${form} opens the theme choices`, async ({ page }) => {
    await openAt(page, width);
    const side = navigationForm(page, form);

    await themeControl(side, 'Tema: come il sistema').click();
    await themeChoice(page, 'Scuro').click();

    await expect(documentRoot(page)).toHaveClass(DARK_CLASS);
    await expect(themeControl(side, 'Tema: scuro')).toBeVisible();
  });
}

test('the position control is hidden when location is denied', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.permissions.query = async () =>
      Object.assign(new EventTarget(), { state: 'denied' }) as PermissionStatus;
  });
  await openAt(page, EXPANDED);
  const position = positionControl(page);

  await expect(navigationForm(page, 'sidebar')).toBeVisible();
  await expect(position).toHaveCount(0);
  await page.setViewportSize({ width: MEDIUM, height: PHONE_HEIGHT });
  await expect(navigationForm(page, 'nav-rail')).toBeVisible();
  await expect(position).toHaveCount(0);
  await page.setViewportSize({ width: PHONE, height: PHONE_HEIGHT });
  await accountMenuButton(page).click();
  await expect(menuItem(page)).toHaveCount(3);
});

test('the skip link moves focus to the main content without reloading', async ({ page }) => {
  await openAt(page, EXPANDED, '/saved');
  await expect(firstSavedPlace(page)).toBeVisible();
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
    const profile = profileLink(page);
    await profile.focus();

    await page.keyboard.press('Escape');

    await expect(profile).toBeVisible();
  });
}

test('a short window keeps every rail control reachable', async ({ page }) => {
  await openAt(page, MEDIUM, '/', LANDSCAPE_PHONE_HEIGHT);
  const profile = profileLink(page);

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

    await expect(newPasswordField(page)).toHaveCSS('font-size', fontSize);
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
