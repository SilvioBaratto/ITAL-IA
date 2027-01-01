import { expect, test, type Locator, type Page } from '@playwright/test';
import type { RichChatResponse } from '../src/app/models/chat.model';
import type { SavedItem, SavedItemCategory } from '../src/app/models/saved-item.model';
import {
  breadcrumb,
  categoryFilters,
  CHAT_STREAM_REQUEST,
  LANDING_PATH,
  log,
  optionNamed,
  PLACE_PATH,
  REGION_PATH,
  SAVED_PATH,
  SAVED_REQUEST,
  sendQuestion,
  tableNamed,
} from './support/app-elements';
import { scrolledSideways } from './support/measures';
import { CHAT_ANSWER, SAVED_ITEMS } from './support/mock-data';
import { openShell } from './support/open-app';
import { answerReply, savedListReply } from './support/spec-replies';
import { DESKTOP_WIDTH, SMALL_PHONE_WIDTH, VIEWPORT_HEIGHT } from './support/viewports';

const WHEEL_STEP = 200;
const DRAG_DISTANCE = 100;
/** Far enough into the bar to take hold of its thumb, which starts at the left. */
const THUMB_GRIP = 40;
/** A focus outline and its offset. */
const FOCUS_RING_REACH = 4;
const TABLE_COLUMNS = 8;
const CODE_LINE_WORDS = 40;
const [, SAVED_MUSEUM] = SAVED_ITEMS;
const REGION_ROWS = '.region-row';
const PLACE_ROWS = '.row';
const SAVED_FILTER_ROWS = '.saved-filters';
const ROW_PAGES = [
  { name: 'Italiapedia', path: LANDING_PATH, rows: REGION_ROWS, count: 4 },
  { name: 'a region', path: REGION_PATH, rows: `${PLACE_ROWS}, ${REGION_ROWS}`, count: 2 },
  { name: 'a place', path: PLACE_PATH, rows: PLACE_ROWS, count: 1 },
  { name: 'the saved places', path: SAVED_PATH, rows: SAVED_FILTER_ROWS, count: 1 },
];
const OTHER_CATEGORIES: SavedItemCategory[] = ['WINE', 'EVENT', 'EXPERIENCE', 'PLACE'];
/** Enough categories for the row of filters to overflow. */
const SPREAD_ITEMS: SavedItem[] = [
  ...SAVED_ITEMS,
  ...OTHER_CATEGORIES.map((category) => ({
    ...SAVED_MUSEUM,
    id: `saved-${category}`,
    name: `Tappa ${category}`,
    category,
  })),
];

// A headless browser hides scrollbars unless told otherwise, so none could be seen under test.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const savedFilters = (page: Page) => page.locator(SAVED_FILTER_ROWS);

/** The room an element takes, what of it goes to scrollbars, and whether its content fits. */
const measureScroller = (element: Locator) =>
  element.evaluate((node: HTMLElement) => ({
    height: node.offsetHeight,
    bar: node.offsetHeight - node.clientHeight,
    sideBar: node.offsetWidth - node.clientWidth,
    overflows: node.scrollWidth > node.clientWidth,
    hiddenBelow: node.scrollHeight - node.clientHeight,
  }));

/** How far above the bar the lowest chip or card of a row ends. */
const roomAboveBar = (row: Locator) =>
  row.evaluate((node: HTMLElement) => {
    const barTop = node.getBoundingClientRect().top + node.clientHeight;
    const items = node.querySelectorAll('mat-chip-option, app-region-card, .slot');
    return barTop - Math.max(...Array.from(items, (item) => item.getBoundingClientRect().bottom));
  });

/** Opens a page on the narrowest phone, with saved places enough to overflow their filters. */
const openNarrow = (page: Page, path: string) =>
  openShell(page, {
    path,
    width: SMALL_PHONE_WIDTH,
    intercept: () =>
      page.route(SAVED_REQUEST, (route) => route.fulfill(savedListReply(SPREAD_ITEMS))),
  });

async function openAnswer(page: Page, answer: RichChatResponse): Promise<void> {
  await openNarrow(page, '/');
  await page.route(CHAT_STREAM_REQUEST, (route) => route.fulfill(answerReply(answer)));
  await sendQuestion(page, 'Quali vini?');
}

test.describe('with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'Hover, wheel and drag need a mouse');

  for (const { name, path, rows, count } of ROW_PAGES) {
    test(`the rows of ${name} show a bar clear of their content, at an unchanging height`, async ({
      page,
    }) => {
      await openNarrow(page, path);
      const scrollingRows = page.locator(rows);
      await expect(scrollingRows).toHaveCount(count);

      for (const row of await scrollingRows.all()) {
        await page.mouse.move(0, 0);
        await row.scrollIntoViewIfNeeded();
        const restingSize = await measureScroller(row);

        expect(restingSize).toMatchObject({ overflows: true, sideBar: 0, hiddenBelow: 0 });
        expect(restingSize.bar).toBeGreaterThan(0);
        expect(await roomAboveBar(row)).toBeGreaterThanOrEqual(FOCUS_RING_REACH);
        await row.hover();
        expect(await measureScroller(row)).toEqual(restingSize);
        // A region without content is a focusable card rather than a link.
        await row.locator('button:enabled, a[href], [tabindex]').first().focus();
        expect(await measureScroller(row)).toEqual(restingSize);
      }
    });
  }

  test('a row that fits shows no bar', async ({ page }) => {
    await openNarrow(page, SAVED_PATH);
    await expect(savedFilters(page)).toHaveCount(1);

    await page.setViewportSize({ width: DESKTOP_WIDTH, height: VIEWPORT_HEIGHT });

    const filters = savedFilters(page);
    expect(await measureScroller(filters)).toMatchObject({ overflows: false, bar: 0 });
    await filters.hover();
    await expect(filters).not.toHaveCSS('cursor', 'grab');
  });

  test('a row that overflows offers to be grabbed', async ({ page }) => {
    await openNarrow(page, SAVED_PATH);
    const filters = savedFilters(page).first();

    await filters.hover();

    await expect(filters).toHaveCSS('cursor', 'grab');
  });

  test('dragging the bar scrolls the row the way the thumb moves', async ({ page }) => {
    await openNarrow(page, SAVED_PATH);
    const filters = categoryFilters(page).locator('..');
    const bounds = (await filters.boundingBox())!;
    const barMiddle = bounds.y + bounds.height - (await measureScroller(filters)).bar / 2;

    await page.mouse.move(bounds.x + THUMB_GRIP, barMiddle);
    await page.mouse.down();
    await page.mouse.move(bounds.x + THUMB_GRIP + DRAG_DISTANCE, barMiddle, { steps: 5 });
    await page.mouse.up();

    await expect.poll(scrolledSideways(filters)).toBeGreaterThan(0);
  });

  test('the wheel scrolls the saved filters that overflow', async ({ page }) => {
    await openNarrow(page, SAVED_PATH);
    const filters = savedFilters(page);

    await filters.hover();
    await page.mouse.wheel(0, WHEEL_STEP);

    await expect.poll(scrolledSideways(filters)).toBeGreaterThan(0);
  });

  test('a row that stops overflowing after a drag still takes clicks', async ({ page }) => {
    await openNarrow(page, SAVED_PATH);
    const museums = optionNamed(categoryFilters(page), 'Museo');
    const filtersBox = (await categoryFilters(page).boundingBox())!;
    const middleY = filtersBox.y + filtersBox.height / 2;
    await page.mouse.move(filtersBox.x + DRAG_DISTANCE, middleY);
    await page.mouse.down();
    await page.mouse.move(filtersBox.x, middleY);
    await page.mouse.up();

    await page.setViewportSize({ width: DESKTOP_WIDTH, height: VIEWPORT_HEIGHT });
    await museums.click();

    await expect(museums).toHaveAttribute('aria-selected', 'true');
  });

  for (const path of [REGION_PATH, PLACE_PATH, SAVED_PATH]) {
    test(`the path at the top of ${path} draws no bar while it fits`, async ({ page }) => {
      await openNarrow(page, path);
      const trail = breadcrumb(page);

      await expect(trail).toHaveCSS('scrollbar-width', 'thin');
      expect(await measureScroller(trail)).toMatchObject({
        bar: 0,
        sideBar: 0,
        hiddenBelow: 0,
      });
    });
  }

  test('a wide table of an answer keeps its thin bar', async ({ page }) => {
    const columnTitles = Array.from({ length: TABLE_COLUMNS }, (_, column) => `Colonna ${column}`);
    await openAnswer(page, {
      ...CHAT_ANSWER,
      tables: [{ title: 'Larga', headers: columnTitles, rows: [columnTitles] }],
    });
    await expect(tableNamed(page, 'Larga')).toBeVisible();

    const scroller = page.locator('.table-scroll');
    await expect(scroller).toHaveCSS('scrollbar-width', 'thin');
    expect((await measureScroller(scroller)).bar).toBeGreaterThan(0);
  });

  test('a long line of code in an answer has a thin bar', async ({ page }) => {
    const codeLine = 'parola '.repeat(CODE_LINE_WORDS);
    await openAnswer(page, { ...CHAT_ANSWER, text: `\`\`\`\n${codeLine}\n\`\`\`` });
    const code = log(page).locator('pre');

    await expect(code).toHaveCSS('scrollbar-width', 'thin');
    expect((await measureScroller(code)).bar).toBeGreaterThan(0);
  });
});

test.describe('on a touch screen', () => {
  test.skip(({ isMobile }) => !isMobile, 'A mouse is covered above');

  for (const { name, path, rows, count } of ROW_PAGES) {
    test(`the rows of ${name} scroll without a bar`, async ({ page }) => {
      await openNarrow(page, path);
      const scrollingRows = page.locator(rows);
      await expect(scrollingRows).toHaveCount(count);

      for (const row of await scrollingRows.all()) {
        expect(await measureScroller(row)).toMatchObject({ overflows: true, bar: 0 });
      }
    });
  }
});
