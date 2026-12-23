import { expect, test, type Locator, type Page } from '@playwright/test';
import type { SavedItem, SavedItemCategory } from '../src/app/models/saved-item.model';
import { mockBackend } from './support/mock-backend';
import { CHAT_ANSWER, POIS, SAVED_ITEMS } from './support/mock-data';

const NARROW = 360;
const HEIGHT = 844;
const WHEEL_STEP = 200;
const TABLE_COLUMNS = 8;
const CORS = { 'access-control-allow-origin': '*' };
const REGION_PATH = '/italiapedia/friuli-venezia-giulia';
const ROW_PAGES = [
  { name: 'Italiapedia', path: '/italiapedia', rows: '.region-row', count: 4 },
  { name: 'a region', path: REGION_PATH, rows: '.row, .region-row', count: 2 },
  { name: 'a place', path: `${REGION_PATH}/${POIS[0].id}`, rows: '.row', count: 1 },
  { name: 'the saved places', path: '/saved', rows: '.saved-filters', count: 2 },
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
    ...SAVED_ITEMS[1],
    id: `saved-${region}`,
    name: `Tappa in ${region}`,
    region,
    category,
  })),
];

// A headless browser hides scrollbars unless told otherwise, so none could be seen under test.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });
test.skip(({ isMobile }) => isMobile, 'Hover and wheel need a mouse');

const savedFilters = (page: Page) => page.locator('.saved-filters');

/** The room an element takes, and the part of it that goes to a horizontal scrollbar. */
const shape = (element: Locator) =>
  element.evaluate((node: HTMLElement) => ({
    height: node.offsetHeight,
    bar: node.offsetHeight - node.clientHeight,
    overflows: node.scrollWidth > node.clientWidth,
  }));

async function openNarrow(page: Page, path: string): Promise<void> {
  await mockBackend(page);
  await page.route(/\/api\/v1\/saved-items\?/, (route) =>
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
  await page.setViewportSize({ width: NARROW, height: HEIGHT });
  await page.goto(path);
  await expect(page.locator('#main-content')).toBeFocused();
}

for (const { name, path, rows, count } of ROW_PAGES) {
  test(`the rows of ${name} draw no bar and keep their height under the pointer`, async ({
    page,
  }) => {
    await openNarrow(page, path);
    const found = page.locator(rows);
    await expect(found).toHaveCount(count);

    for (const row of await found.all()) {
      await page.mouse.move(0, 0);
      await row.scrollIntoViewIfNeeded();
      const resting = await shape(row);
      await row.hover();

      expect(resting.overflows).toBe(true);
      expect(await shape(row)).toEqual({ ...resting, bar: 0 });
    }
  });
}

test('the wheel scrolls the saved filters that overflow', async ({ page }) => {
  await openNarrow(page, '/saved');
  await expect(savedFilters(page)).toHaveCount(2);

  for (const filters of await savedFilters(page).all()) {
    await filters.hover();
    await page.mouse.wheel(0, WHEEL_STEP);

    await expect.poll(() => filters.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  }
});

test('a wide table of an answer keeps its thin bar', async ({ page }) => {
  const headers = Array.from({ length: TABLE_COLUMNS }, (_, column) => `Colonna ${column}`);
  const data = { ...CHAT_ANSWER, tables: [{ title: 'Larga', headers, rows: [headers] }] };
  await openNarrow(page, '/');
  await page.route('**/api/v1/chat/stream', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      headers: CORS,
      body: `data: ${JSON.stringify({ type: 'complete', done: true, data })}\n\n`,
    }),
  );

  const composer = page.getByRole('textbox', { name: 'Messaggio' });
  await composer.fill('Quali vini?');
  await composer.press('Enter');
  await expect(page.getByRole('table', { name: 'Larga' })).toBeVisible();

  const scroller = page.locator('.table-scroll');
  await expect(scroller).toHaveCSS('scrollbar-width', 'thin');
  expect((await shape(scroller)).bar).toBeGreaterThan(0);
});
