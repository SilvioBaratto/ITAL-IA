import { expect, test, type Locator, type Page } from '@playwright/test';
import type { RichChatResponse } from '../src/app/models/chat.model';
import type { SavedItem, SavedItemCategory } from '../src/app/models/saved-item.model';
import {
  answerStream,
  CHAT_STREAM_REQUEST,
  composer,
  log,
  mainContent,
  PHONE_HEIGHT,
  REGION_PATH,
  SAVED_REQUEST,
  SMALL_PHONE,
} from './support/app-elements';
import { CORS, mockBackend } from './support/mock-backend';
import { CHAT_ANSWER, POIS, SAVED_ITEMS } from './support/mock-data';

/** Wide enough for every filter to show at once. */
const WIDE = 1440;
const WHEEL_STEP = 200;
const DRAG_DISTANCE = 100;
/** Far enough into the bar to take hold of its thumb, which starts at the left. */
const THUMB_GRIP = 40;
/** A focus outline and its offset. */
const FOCUS_RING_REACH = 4;
const TABLE_COLUMNS = 8;
const CODE_LINE_WORDS = 40;
const [, SAVED_MUSEUM] = SAVED_ITEMS;
const PLACE_PATH = `${REGION_PATH}/${POIS[0].id}`;
const REGION_ROWS = '.region-row';
const PLACE_ROWS = '.row';
const SAVED_FILTER_ROWS = '.saved-filters';
const ROW_PAGES = [
  { name: 'Italiapedia', path: '/italiapedia', rows: REGION_ROWS, count: 4 },
  { name: 'a region', path: REGION_PATH, rows: `${PLACE_ROWS}, ${REGION_ROWS}`, count: 2 },
  { name: 'a place', path: PLACE_PATH, rows: PLACE_ROWS, count: 1 },
  { name: 'the saved places', path: '/saved', rows: SAVED_FILTER_ROWS, count: 2 },
];
const ELSEWHERE: [region: string, category: SavedItemCategory][] = [
  ['toscana', 'WINE'],
  ['lazio', 'EVENT'],
  ['veneto', 'EXPERIENCE'],
  ['sicilia', 'PLACE'],
];
/** Enough regions and categories for both rows of filters to overflow. */
const SPREAD_ITEMS: SavedItem[] = [
  ...SAVED_ITEMS,
  ...ELSEWHERE.map(([region, category]) => ({
    ...SAVED_MUSEUM,
    id: `saved-${region}`,
    name: `Tappa in ${region}`,
    region,
    category,
  })),
];

// A headless browser hides scrollbars unless told otherwise, so none could be seen under test.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const rowsMatching = (page: Page, selector: string) => page.locator(selector);
const savedFilters = (page: Page) => rowsMatching(page, SAVED_FILTER_ROWS);
const categoryFilters = (page: Page) => page.getByRole('listbox', { name: 'Filtra per categoria' });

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

async function openNarrow(page: Page, path: string): Promise<void> {
  await mockBackend(page);
  await page.route(SAVED_REQUEST, (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        data: SPREAD_ITEMS,
        total: SPREAD_ITEMS.length,
        limit: SPREAD_ITEMS.length,
        offset: 0,
      },
    }),
  );
  await page.setViewportSize({ width: SMALL_PHONE, height: PHONE_HEIGHT });
  await page.goto(path);
  await expect(mainContent(page)).toBeFocused();
}

async function openAnswer(page: Page, answer: RichChatResponse): Promise<void> {
  await openNarrow(page, '/');
  await page.route(CHAT_STREAM_REQUEST, (route) =>
    route.fulfill({ ...answerStream(answer), headers: CORS }),
  );
  await composer(page).fill('Quali vini?');
  await composer(page).press('Enter');
}

test.describe('with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'Hover, wheel and drag need a mouse');

  for (const { name, path, rows, count } of ROW_PAGES) {
    test(`the rows of ${name} show a bar clear of their content, at an unchanging height`, async ({
      page,
    }) => {
      await openNarrow(page, path);
      const scrollingRows = rowsMatching(page, rows);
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
    await openNarrow(page, '/saved');
    await expect(savedFilters(page)).toHaveCount(2);

    await page.setViewportSize({ width: WIDE, height: PHONE_HEIGHT });

    for (const filters of await savedFilters(page).all()) {
      expect(await measureScroller(filters)).toMatchObject({ overflows: false, bar: 0 });
    }
  });

  test('dragging the bar scrolls the row the way the thumb moves', async ({ page }) => {
    await openNarrow(page, '/saved');
    const filters = categoryFilters(page).locator('..');
    const bounds = (await filters.boundingBox())!;
    const barMiddle = bounds.y + bounds.height - (await measureScroller(filters)).bar / 2;

    await page.mouse.move(bounds.x + THUMB_GRIP, barMiddle);
    await page.mouse.down();
    await page.mouse.move(bounds.x + THUMB_GRIP + DRAG_DISTANCE, barMiddle, { steps: 5 });
    await page.mouse.up();

    await expect.poll(() => filters.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  });

  test('the wheel scrolls the saved filters that overflow', async ({ page }) => {
    await openNarrow(page, '/saved');
    await expect(savedFilters(page)).toHaveCount(2);

    for (const filters of await savedFilters(page).all()) {
      await filters.hover();
      await page.mouse.wheel(0, WHEEL_STEP);

      await expect.poll(() => filters.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
    }
  });

  test('a row that stops overflowing after a drag still takes clicks', async ({ page }) => {
    await openNarrow(page, '/saved');
    const museums = categoryFilters(page).getByRole('option', { name: 'Museo' });
    const filtersBox = (await categoryFilters(page).boundingBox())!;
    const middleY = filtersBox.y + filtersBox.height / 2;
    await page.mouse.move(filtersBox.x + DRAG_DISTANCE, middleY);
    await page.mouse.down();
    await page.mouse.move(filtersBox.x, middleY);
    await page.mouse.up();

    await page.setViewportSize({ width: WIDE, height: PHONE_HEIGHT });
    await museums.click();

    await expect(museums).toHaveAttribute('aria-selected', 'true');
  });

  for (const path of [REGION_PATH, PLACE_PATH, '/saved']) {
    test(`the path at the top of ${path} draws no bar while it fits`, async ({ page }) => {
      await openNarrow(page, path);
      const breadcrumb = page.getByRole('navigation', { name: 'Percorso' });

      await expect(breadcrumb).toHaveCSS('scrollbar-width', 'thin');
      expect(await measureScroller(breadcrumb)).toMatchObject({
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
    await expect(page.getByRole('table', { name: 'Larga' })).toBeVisible();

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
      const scrollingRows = rowsMatching(page, rows);
      await expect(scrollingRows).toHaveCount(count);

      for (const row of await scrollingRows.all()) {
        expect(await measureScroller(row)).toMatchObject({ overflows: true, bar: 0 });
      }
    });
  }
});
