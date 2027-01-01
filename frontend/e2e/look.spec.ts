import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accountEmail,
  accountMenuButton,
  addressText,
  answerLink,
  askAQuestion,
  askToDeleteAccount,
  CHAT_STREAM_REQUEST,
  composer,
  confirmation,
  dialogContainer,
  documentRoot,
  emailField,
  errorAlert,
  firstSavedPlace,
  FORGOT_PASSWORD_PATH,
  headings,
  HOME_REGION,
  icons,
  LANDING_PATH,
  log,
  mainContent,
  mainNavigation,
  mapLink,
  namedRegion,
  navigationForm,
  navigationLink,
  newChatButton,
  notFoundHeading,
  OTHER_REGION,
  otherRegionName,
  pageHeading,
  picker,
  PLACE_PATH,
  placePage,
  positionControl,
  PROFILE_PATH,
  REGION_PATH,
  regionButton,
  regionOption,
  SAVED_PATH,
  sendQuestion,
  sourceNumber,
  subsectionHeadings,
  UNKNOWN_PATH,
} from './support/app-elements';
import { boundingBoxOf, contrastOf, resolveStyle, smallText, spacedText } from './support/measures';
import { SAVED_ITEMS } from './support/mock-data';
import { openApp, openShell } from './support/open-app';
import { BODILESS_FAILURE } from './support/spec-replies';
import {
  DESKTOP_WIDTH,
  EXPANDED_MIN_WIDTH,
  EXPANDED_WIDTH,
  MEDIUM_WIDTH,
  PHONE_WIDTH,
  WIDTHS_ARE_SET_HERE,
} from './support/viewports';

// The details of the look that came over to Material from the design it replaces.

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
const LARGE_TITLE_SIZE = '36px';
const CHAT_PATH = '/';
const AVATAR_SIZE = '36px';
const SMALL_LABEL_SIZE = '13px';
const BOLD = '700';
const WIDEST_CARD_PX = 832;

test.skip(({ isMobile }) => isMobile, WIDTHS_ARE_SET_HERE);

const cardActions = (page: Page) => page.locator('mat-card-actions').first();

for (const [width, size] of [
  [PHONE_WIDTH, '32px'],
  [DESKTOP_WIDTH, LARGE_TITLE_SIZE],
] as const) {
  test(`the title of a region is ${size} at ${width}px`, async ({ page }) => {
    await openApp(page, { width, path: REGION_PATH });

    await expect(pageHeading(page, HOME_REGION)).toHaveCSS('font-size', size);
  });
}

// Beside the side navigation a third column would leave the cards too narrow to read.
for (const [width, columns] of [
  [PHONE_WIDTH, 1],
  [EXPANDED_MIN_WIDTH, 2],
  [EXPANDED_WIDTH, 3],
  [DESKTOP_WIDTH, 3],
]) {
  test(`a region lists ${columns} places a row at ${width}px`, async ({ page }) => {
    await openApp(page, { width, path: REGION_PATH });
    const grid = page.locator('.places').first();
    await expect(grid).toBeVisible();

    await expect
      .poll(() =>
        grid.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
      )
      .toBe(columns);
  });
}

const firstCard = (page: Page) => mainContent(page).locator('mat-card').first();

// What spans the column of each page of the shell, beyond the Italiapedia landing page.
const COLUMN_CONTENT: [path: string, content: (page: Page) => Locator][] = [
  [REGION_PATH, firstCard],
  [PLACE_PATH, firstCard],
  [SAVED_PATH, (page) => page.getByRole('list', { name: 'Elementi salvati' })],
  [PROFILE_PATH, firstCard],
  [CHAT_PATH, (page) => page.getByRole('form', { name: 'Invia un messaggio' })],
  // The chat's opening screen, which is laid out apart from the composer.
  [CHAT_PATH, (page) => page.locator('app-chat-empty-state')],
];

async function sidesOf(content: Locator) {
  await expect(content).toBeVisible();
  const { x, width } = await boundingBoxOf(content);
  return { x, width };
}

// One column for every page of the shell, so that nothing moves or changes width on the way from one
// page to the next.
for (const width of [
  PHONE_WIDTH,
  MEDIUM_WIDTH,
  EXPANDED_MIN_WIDTH,
  EXPANDED_WIDTH,
  DESKTOP_WIDTH,
]) {
  test(`the pages of the app share one column at ${width}px`, async ({ page }) => {
    await openShell(page, { width, path: LANDING_PATH });
    const landing = await sidesOf(firstCard(page));

    for (const [path, content] of COLUMN_CONTENT) {
      await page.goto(path);
      expect.soft(await sidesOf(content(page)), path).toEqual(landing);
    }

    if (width === DESKTOP_WIDTH) expect(landing.width).toBe(WIDEST_CARD_PX);
  });
}

test('the title of the profile page starts where its cards do', async ({ page }) => {
  await openShell(page, { width: DESKTOP_WIDTH, path: PROFILE_PATH });
  const title = await sidesOf(pageHeading(page, 'Profilo'));

  expect(title.x).toBe((await sidesOf(firstCard(page))).x);
});

const TEXT_CARDS: [name: string, path: string, card: (page: Page) => Locator][] = [
  ['a place description', PLACE_PATH, (page) => namedRegion(page, 'Descrizione')],
  ['a region introduction', REGION_PATH, (page) => page.locator('app-region-header mat-card')],
];

for (const [name, path, card] of TEXT_CARDS) {
  // Room that differs from one side to the other reads as lines broken too early.
  test(`${name} runs the full width of its card`, async ({ page }) => {
    await openShell(page, { width: DESKTOP_WIDTH, path });
    const outer = await sidesOf(card(page));
    const text = await sidesOf(card(page).locator('p'));

    expect(outer.x + outer.width - (text.x + text.width)).toBeCloseTo(text.x - outer.x, 0);
  });
}

test(`the title of the missing page is ${LARGE_TITLE_SIZE}`, async ({ page }) => {
  await openApp(page, { width: PHONE_WIDTH, path: UNKNOWN_PATH });

  await expect(notFoundHeading(page)).toHaveCSS('font-size', LARGE_TITLE_SIZE);
});

test('a form sets its text without letter spacing', async ({ page }) => {
  await openApp(page, { signedIn: false, path: FORGOT_PASSWORD_PATH });
  await expect(emailField(page)).toBeVisible();

  expect(await spacedText(page)).toEqual([]);
});

test('no text of an answer is set below 11px', async ({ page }) => {
  await openApp(page, { width: PHONE_WIDTH });

  await askAQuestion(page);

  expect(await smallText(page)).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`the brand colour stays readable on its own tint in ${theme}`, async ({ page }) => {
    const expectReadable = (words: Locator) =>
      expect.poll(() => contrastOf(words)).toBeGreaterThanOrEqual(SMALL_TEXT_RATIO);

    await openApp(page, { theme, width: DESKTOP_WIDTH });
    await askAQuestion(page);
    await expectReadable(sourceNumber(page));
    await expectReadable(answerLink(page));
    await answerLink(page).hover();
    await expectReadable(answerLink(page));

    await page.goto(SAVED_PATH);
    await expectReadable(page.locator('app-saved-category-badge.is-restaurant').first());

    await page.goto(PLACE_PATH);
    await expectReadable(placePage(page).locator('.badge'));
  });

  test(`a failed answer and its way out stay readable in ${theme}`, async ({ page }) => {
    await openApp(page, {
      theme,
      width: DESKTOP_WIDTH,
      intercept: () => page.route(CHAT_STREAM_REQUEST, (route) => route.fulfill(BODILESS_FAILURE)),
    });
    await sendQuestion(page);
    const alert = errorAlert(log(page));

    const label = alert.getByText('Riprova', { exact: true });
    for (const words of [alert.getByText('Qualcosa è andato storto'), label]) {
      await expect.poll(() => contrastOf(words)).toBeGreaterThanOrEqual(SMALL_TEXT_RATIO);
    }
  });
}

test('a tap at the top or bottom edge of the composer reaches its field', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH });
  const pillBox = await boundingBoxOf(page.getByRole('form', { name: 'Invia un messaggio' }));

  // Tried again as a whole: the shell's late move of the focus can follow the first tap.
  const x = pillBox.x + pillBox.width * OVER_THE_FIELD;
  for (const y of [
    pillBox.y + PILL_EDGE_INSET_PX,
    pillBox.y + pillBox.height - PILL_EDGE_INSET_PX,
  ]) {
    await expect(async () => {
      await composer(page).blur();
      await page.mouse.click(x, y);

      await expect(composer(page)).toBeFocused({ timeout: FOCUS_TIMEOUT_MS });
    }).toPass({ timeout: TAP_RETRY_TIMEOUT_MS });
  }
});

test('the buttons at the end of the top bar each have 48px of their own', async ({ page }) => {
  await openApp(page, { width: PHONE_WIDTH });

  const newChatBox = await boundingBoxOf(newChatButton(page));
  const accountBox = await boundingBoxOf(accountMenuButton(page));

  expect(accountBox.x - (newChatBox.x + newChatBox.width)).toBeGreaterThanOrEqual(
    MIN_BUTTON_GAP_PX,
  );
});

test('the buttons at the foot of the rail each have 48px of their own', async ({ page }) => {
  await openShell(page, { width: MEDIUM_WIDTH });
  const rail = navigationForm(page, 'nav-rail');

  const upper = await boundingBoxOf(regionButton(rail));
  const lower = await boundingBoxOf(positionControl(rail));

  expect(lower.y - (upper.y + upper.height)).toBeGreaterThanOrEqual(MIN_BUTTON_GAP_PX);
});

test('the current page is heavier than the others in the sidebar', async ({ page }) => {
  await openShell(page, { width: DESKTOP_WIDTH, path: SAVED_PATH });

  await expect(navigationLink(page, 'Salvati')).toHaveCSS('font-weight', BOLD);
  await expect(navigationLink(page, 'Chat')).toHaveCSS('font-weight', '500');
});

const STATEFUL_CONTROLS: [name: string, width: number, control: (page: Page) => Locator][] = [
  ['the region button of the top bar', PHONE_WIDTH, regionButton],
  ['a destination of the bottom bar', PHONE_WIDTH, (page) => navigationLink(page, 'Salvati')],
  ['an item of the sidebar', DESKTOP_WIDTH, newChatButton],
];

for (const [name, width, control] of STATEFUL_CONTROLS) {
  test(`${name} shows that it is pressed`, async ({ page }) => {
    await openShell(page, { width });
    // Counted over the control and what it holds: a destination layers the pill around its icon.
    const layers = () =>
      control(page).evaluate(
        (element) =>
          [element, ...element.querySelectorAll('*')].filter((node) =>
            getComputedStyle(node).backgroundImage.includes('linear-gradient'),
          ).length,
      );

    await control(page).hover();
    await page.mouse.down();

    await expect.poll(layers).toBe(1);
    await page.mouse.up();
  });
}

test('pulling past the top of the app does not reload it', async ({ page }) => {
  await openShell(page, { width: PHONE_WIDTH });

  await expect(documentRoot(page)).toHaveCSS('overscroll-behavior-y', 'contain');
});

test('the region sheet keeps its text sizes and spacing', async ({ page }) => {
  await openApp(page, { width: PHONE_WIDTH });

  await regionButton(page).click();

  const title = headings(picker(page));
  await expect(title).toHaveCSS('font-size', '17px');
  await expect(title).toHaveCSS('font-weight', BOLD);
  const regionLabel = otherRegionName(regionOption(page, OTHER_REGION));
  await expect(regionLabel).toHaveCSS('font-size', '15px');
  await expect(picker(page).getByText('Nord', { exact: true })).toHaveCSS('text-transform', 'none');
  expect(await spacedText(page)).toEqual([]);
});

test('the account page and its confirmation keep their weights', async ({ page }) => {
  await openShell(page, { path: PROFILE_PATH });

  await askToDeleteAccount(page);

  await expect(headings(confirmation(page))).toHaveCSS('font-weight', BOLD);
  await expect(accountEmail(page)).toHaveCSS('font-weight', '500');
  expect(await spacedText(page)).toEqual([]);
});

for (const [width, avatar] of [
  [PHONE_WIDTH, (page: Page) => accountMenuButton(page).locator('.top-bar-avatar')],
  [MEDIUM_WIDTH, (page: Page) => navigationForm(page, 'nav-rail').locator('.rail-avatar')],
] as const) {
  test(`the initials sit in a ${AVATAR_SIZE} circle at ${width}px`, async ({ page }) => {
    await openApp(page, { width });

    await expect(avatar(page)).toHaveCSS('width', AVATAR_SIZE);
    await expect(avatar(page)).toHaveCSS('font-size', SMALL_LABEL_SIZE);
  });
}

test('a saved card keeps its tinted actions and small print', async ({ page }) => {
  await openApp(page, { width: DESKTOP_WIDTH, path: SAVED_PATH });

  const tint = await resolveStyle(
    page,
    'color-mix(in srgb, var(--mat-sys-surface-container-highest) 50%, transparent)',
    'background-color',
  );

  await expect(cardActions(page)).toHaveCSS('background-color', tint);
  const map = mapLink(page.locator('mat-card-actions'), SAVED_ITEMS[0].name);
  await expect(map).toHaveCSS('font-size', SMALL_LABEL_SIZE);
  await expect(addressText(page, SAVED_ITEMS[0])).toHaveCSS('font-weight', '400');
});

test('icons are drawn as thin as before', async ({ page }) => {
  await openApp(page, { width: PHONE_WIDTH, path: SAVED_PATH });

  for (const container of [mainNavigation(page), cardActions(page)]) {
    await expect(icons(container).first()).toHaveAttribute('stroke-width', '1.5');
  }
});

test('the saved detail has semibold block titles over a blurred page', async ({ page }) => {
  await openShell(page, { width: DESKTOP_WIDTH, path: SAVED_PATH });

  // The card's button lies over its name, so the click that lands there opens the detail.
  await firstSavedPlace(page).click({ force: true });

  const blockTitle = subsectionHeadings(dialogContainer(page)).first();
  await expect(blockTitle).toHaveCSS('font-weight', '600');
  await expect(page.locator('.cdk-overlay-backdrop')).toHaveCSS('backdrop-filter', 'blur(8px)');
});
