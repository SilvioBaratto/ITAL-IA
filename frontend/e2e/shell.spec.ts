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
  focusedContent,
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
  noticeMessage,
  PLACE_PATH,
  positionControl,
  PROFILE_PATH,
  profileLink,
  regionButton,
  removeSavedButton,
  SAVED_PATH,
  SCROLL_BLOCKED_CLASS,
  sendButton,
  signOutButton,
  themeChoice,
  themeControl,
  undoOrCancelButton,
  UPDATE_PASSWORD_PATH,
} from './support/app-elements';
import { boundingBoxOf } from './support/measures';
import { POIS, SAVED_ITEMS } from './support/mock-data';
import { openShell } from './support/open-app';
import {
  EXPANDED_MIN_WIDTH,
  EXPANDED_WIDTH,
  MEDIUM_MIN_WIDTH,
  MEDIUM_WIDTH,
  PHONE_WIDTH,
  SMALL_PHONE_WIDTH,
  VIEWPORT_HEIGHT,
  WIDTHS_ARE_SET_HERE,
} from './support/viewports';

const LINES_PAST_THE_COMPOSER_LIMIT = 12;
const LANDSCAPE_PHONE_HEIGHT = 360;
const COMPOSER_LINE_HEIGHT = 24;
const COMPOSER_MAX_HEIGHT = 168;
const NOTICE_MAX_GAP = 128;
/** Below this width fields hold the size that keeps iOS from zooming in on them. */
const ZOOM_SAFE_BELOW = 768;
const NAVIGATIONS = ['nav-bar', 'nav-rail', 'sidebar'] as const;
const SAVED_NAME = SAVED_ITEMS[0].name;

test.skip(({ isMobile }) => isMobile, WIDTHS_ARE_SET_HERE);

async function removeSavedItem(page: Page): Promise<void> {
  await removeSavedButton(page, SAVED_NAME).click();
  await expect(notice(page)).toBeVisible();
}

const height = (locator: Locator) => async () => (await boundingBoxOf(locator)).height;

// Bounded on both sides: a notice is laid out at the top of the window for a moment before its
// overlay is positioned, which would pass a bare "ends above" check.
const restsAbove = (upper: Locator, lower: Locator) => async () => {
  const upperBox = await boundingBoxOf(upper);
  const gap = (await boundingBoxOf(lower)).y - (upperBox.y + upperBox.height);
  return gap >= 0 && gap <= NOTICE_MAX_GAP;
};

for (const [width, shown] of [
  [MEDIUM_MIN_WIDTH - 1, 'nav-bar'],
  [MEDIUM_MIN_WIDTH, 'nav-rail'],
  [EXPANDED_MIN_WIDTH - 1, 'nav-rail'],
  [EXPANDED_MIN_WIDTH, 'sidebar'],
] as const) {
  test(`only ${shown} at ${width}px`, async ({ page }) => {
    await openShell(page, { width });

    await expect(navigationForm(page, shown)).toHaveCount(1);
    for (const other of NAVIGATIONS.filter((id) => id !== shown)) {
      await expect(navigationForm(page, other)).toHaveCount(0);
    }
    await expect(mainNavigation(page)).toHaveCount(1);
    await expect(composer(page)).toHaveCount(1);
    await expect(composer(page)).toBeVisible();
  });
}

for (const width of [PHONE_WIDTH, MEDIUM_WIDTH, EXPANDED_WIDTH]) {
  test(`new chat from Salvati opens an empty chat at ${width}px`, async ({ page }) => {
    await openShell(page, { width });
    await askAQuestion(page);
    await navigationLink(page, 'Salvati').click();
    await expect(page).toHaveURL(SAVED_PATH);

    await newChatButton(page).click();

    await expect(page).toHaveURL('/');
    await expect(emptyChat(page)).toBeVisible();
  });

  test(`new chat empties the open chat at ${width}px`, async ({ page }) => {
    await openShell(page, { width });
    await askAQuestion(page);

    await newChatButton(page).click();

    await expect(emptyChat(page)).toBeVisible();
  });

  test(`the draft survives leaving the chat at ${width}px`, async ({ page }) => {
    await openShell(page, { width });
    await composer(page).fill('ciao');

    await navigationLink(page, 'Salvati').click();
    await expect(page).toHaveURL(SAVED_PATH);
    await navigationLink(page, 'Chat').click();

    await expect(composer(page)).toHaveValue('ciao');
  });

  test(`an undo notice stays clear of the composer at ${width}px`, async ({ page }) => {
    await openShell(page, { width, path: SAVED_PATH });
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
  const [{ name }] = POIS;
  await openShell(page, { width: PHONE_WIDTH, path: PLACE_PATH });

  await askInChatButton(page).click();

  await expect(composer(page)).toHaveValue(new RegExp(name));
  await expect(emptyChat(page)).toBeVisible();
});

test('a notice drops back down once the chat is left', async ({ page }) => {
  // The notice scales in, so its box only holds still without motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openShell(page, { width: PHONE_WIDTH, path: SAVED_PATH });
  await removeSavedItem(page);
  const noticeTop = async () => (await boundingBoxOf(notice(page))).y;
  await expect.poll(restsAbove(notice(page), navigationForm(page, 'nav-bar'))).toBe(true);
  const topOnSaved = await noticeTop();

  await navigationLink(page, 'Chat').click();
  await expect.poll(noticeTop).toBeLessThan(topOnSaved);
  await navigationLink(page, 'Salvati').click();

  await expect.poll(noticeTop).toBe(topOnSaved);
});

test('a notice on a phone clears the bottom navigation on other pages', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH, path: SAVED_PATH });
  await removeSavedItem(page);

  await expect.poll(restsAbove(notice(page), navigationForm(page, 'nav-bar'))).toBe(true);
  // The notice itself must still take clicks, and the navigation under its overlay too.
  await navigationLink(page, 'Italiapedia').click();
  await undoOrCancelButton(page).click();
  await expect(notice(page)).toHaveCount(0);
});

test('the region button opens a sheet on phones and a dialog from 600px', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH });
  const sheet = bottomSheet(page);
  const dialog = dialogContainer(page);

  await regionButton(page).click();
  await expect(sheet).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  for (const width of [MEDIUM_MIN_WIDTH, EXPANDED_MIN_WIDTH]) {
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
    await regionButton(page).click();
    await expect(dialog).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

for (const { change, from, to, container } of [
  { change: 'widening from phone', from: PHONE_WIDTH, to: EXPANDED_WIDTH, container: bottomSheet },
  {
    change: 'narrowing to phone',
    from: EXPANDED_WIDTH,
    to: PHONE_WIDTH,
    container: dialogContainer,
  },
]) {
  test(`${change} with the picker open leaves the page usable`, async ({ page }) => {
    await openShell(page, { width: from });
    await regionButton(page).click();
    await expect(container(page)).toBeVisible();

    await page.setViewportSize({ width: to, height: VIEWPORT_HEIGHT });
    await page.keyboard.press('Escape');

    await expect(container(page)).toHaveCount(0);
    await expect(inertContent(page)).toHaveCount(0);
    await expect(documentRoot(page)).not.toHaveClass(SCROLL_BLOCKED_CLASS);
    await navigationLink(page, 'Salvati').click();
    await expect(page).toHaveURL(SAVED_PATH);
  });
}

test('signing out closes an undo notice', async ({ page }) => {
  await openShell(page, { width: EXPANDED_WIDTH, path: SAVED_PATH });
  await removeSavedItem(page);

  await signOutButton(page).click();

  await expect(page).toHaveURL(LOGIN_PATH);
  await expect(notice(page)).toHaveCount(0);
});

test('the phone account menu offers profile, position, theme and sign out', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH });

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
  await openShell(page, { width: MEDIUM_WIDTH });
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
  await expect(page).toHaveURL(PROFILE_PATH);
});

for (const [width, form] of [
  [MEDIUM_WIDTH, 'nav-rail'],
  [EXPANDED_WIDTH, 'sidebar'],
] as const) {
  test(`the ${form} opens the theme choices`, async ({ page }) => {
    await openShell(page, { width });
    const side = navigationForm(page, form);

    await themeControl(side, 'Tema: come il sistema').click();
    await themeChoice(page, 'Scuro').click();

    await expect(documentRoot(page)).toHaveClass(DARK_CLASS);
    await expect(themeControl(side, 'Tema: scuro')).toBeVisible();
  });
}

/** The browser's code for a position that cannot be determined. */
const POSITION_UNAVAILABLE = 2;

for (const width of [PHONE_WIDTH, MEDIUM_WIDTH, EXPANDED_WIDTH]) {
  test(`says when the position cannot be had at ${width}px`, async ({ page }) => {
    await page.addInitScript((code) => {
      navigator.geolocation.getCurrentPosition = (_success, failure) =>
        failure?.({ code } as GeolocationPositionError);
    }, POSITION_UNAVAILABLE);
    await openShell(page, { width });

    if (width === PHONE_WIDTH) {
      await accountMenuButton(page).click();
      await menuItem(page, 'Usa la mia posizione').click();
    } else {
      const form = width === MEDIUM_WIDTH ? 'nav-rail' : 'sidebar';
      await positionControl(navigationForm(page, form)).click();
    }

    await expect(noticeMessage(page)).toHaveText('Posizione non disponibile: riprova');
  });
}

test('a page whose code is gone is loaded afresh', async ({ page }) => {
  await openShell(page, { width: EXPANDED_WIDTH });
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  // The next script the app asks for is the code of the page being opened.
  await page.route(/\.js(\?.*)?$/, (route) => route.abort(), { times: 1 });

  await navigationLink(page, 'Salvati').click();

  await expect(firstSavedPlace(page)).toBeVisible();
  await expect(page).toHaveURL(SAVED_PATH);
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(false);
});

test('the page keeps clear of a notch at its right edge', async ({ page }) => {
  const notch = 50;
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setSafeAreaInsetsOverride', { insets: { right: notch } });

  await openShell(page, { width: EXPANDED_WIDTH });

  const main = await boundingBoxOf(mainContent(page));
  expect(main.x + main.width).toBe(EXPANDED_WIDTH - notch);
});

test('the position control is hidden when location is denied', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.permissions.query = async () =>
      Object.assign(new EventTarget(), { state: 'denied' }) as PermissionStatus;
  });
  await openShell(page, { width: EXPANDED_WIDTH });
  const position = positionControl(page);

  await expect(navigationForm(page, 'sidebar')).toBeVisible();
  await expect(position).toHaveCount(0);
  await page.setViewportSize({ width: MEDIUM_WIDTH, height: VIEWPORT_HEIGHT });
  await expect(navigationForm(page, 'nav-rail')).toBeVisible();
  await expect(position).toHaveCount(0);
  await page.setViewportSize({ width: PHONE_WIDTH, height: VIEWPORT_HEIGHT });
  await accountMenuButton(page).click();
  await expect(menuItem(page)).toHaveCount(3);
});

test('the skip link moves focus to the main content without reloading', async ({ page }) => {
  await openShell(page, { width: EXPANDED_WIDTH, path: SAVED_PATH });
  await expect(firstSavedPlace(page)).toBeVisible();
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  const skipLink = page.getByRole('link', { name: 'Vai al contenuto' });
  await skipLink.focus();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');

  await expect(focusedContent(page)).toHaveCount(1);
  await expect(page).toHaveURL(SAVED_PATH);
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
});

test('announces the page that was opened', async ({ page }) => {
  await openShell(page, { width: EXPANDED_WIDTH });
  await expect(page).toHaveTitle('Chat');

  await navigationLink(page, 'Salvati').click();

  await expect(page.getByText('Pagina: Salvati')).toHaveCount(1);
  await expect(focusedContent(page)).toHaveCount(1);

  // The page scrolls in its own element, which the keys reach only because it has the focus.
  await page.setViewportSize({ width: EXPANDED_WIDTH, height: LANDSCAPE_PHONE_HEIGHT });
  const scrolled = () => focusedContent(page).evaluate((element) => element.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(scrolled).toBeGreaterThan(0);
});

for (const width of [MEDIUM_WIDTH, EXPANDED_WIDTH]) {
  test(`Escape leaves the side navigation in place at ${width}px`, async ({ page }) => {
    await openShell(page, { width });
    const profile = profileLink(page);
    await profile.focus();

    await page.keyboard.press('Escape');

    await expect(profile).toBeVisible();
  });
}

test('a short window keeps every rail control reachable', async ({ page }) => {
  await openShell(page, { width: MEDIUM_WIDTH, height: LANDSCAPE_PHONE_HEIGHT });
  const profile = profileLink(page);

  await profile.focus();

  await expect(profile).toBeInViewport();
});

test('Enter sends and Shift+Enter adds a line', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH });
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
    await openShell(page, { width });
    await expect(composer(page)).toHaveCSS('font-size', fontSize);

    await page.goto(UPDATE_PASSWORD_PATH);

    await expect(newPasswordField(page)).toHaveCSS('font-size', fontSize);
  });
}

test('the composer grows with its text up to its limit and shrinks back', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH });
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
    await openShell(page, { width: SMALL_PHONE_WIDTH });

    await expect.poll(height(composer(page))).toBe(COMPOSER_LINE_HEIGHT);
  });
}
