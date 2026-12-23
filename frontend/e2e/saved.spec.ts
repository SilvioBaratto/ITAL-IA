import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import type { SavedItem } from '../src/app/models/saved-item.model';
import { mockBackend, type RecordedRequest } from './support/mock-backend';
import { SAVED_ITEMS } from './support/mock-data';

const PHONE = 390;
const MEDIUM = 700;
const EXPANDED = 1024;
const DESKTOP = 1440;
const HEIGHT = 844;
const HEADING_WIDTHS = [PHONE, MEDIUM, DESKTOP];
const OUTLASTS_A_TIMED_NOTICE_MS = 6000;
const PAST_THE_SWIPE_THRESHOLD_PX = 120;
const SWIPE_X_PX = 100;
const OK = 200;
const SERVER_ERROR = 500;
const PAGE_SIZE = 20;
const EXTERNAL_SITES = /^https:\/\/(maps\.)?example\.com\//;
const CROSSINGS = [
  { change: 'widens', from: PHONE, to: EXPANDED },
  { change: 'narrows', from: EXPANDED, to: PHONE },
];
const SAVED_LIST_URL = /\/api\/v1\/saved-items(\?.*)?$/;
const SAVED_ITEM_URL = /\/api\/v1\/saved-items\/[^/?]+$/;
const CORS = { 'access-control-allow-origin': '*' };

const [OSTERIA, MUSEUM] = SAVED_ITEMS;
const TUSCAN_PLACE: SavedItem = {
  ...MUSEUM,
  id: 'saved-3',
  name: 'Piazza del Campo',
  category: 'PLACE',
  region: 'toscana',
  address: 'Il Campo, Siena',
};

test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

const content = (page: Page) => page.locator('#main-content');
const pageHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Salvati' });
const savedList = (page: Page) => content(page).getByRole('list', { name: 'Elementi salvati' });
const card = (page: Page, { name }: SavedItem) =>
  savedList(page).getByRole('listitem').filter({ hasText: name });
const openButton = (page: Page, { name }: SavedItem) =>
  page.getByRole('button', { name: `Vedi dettagli di ${name}` });
const removeIn = (scope: Locator, { name }: SavedItem) =>
  scope.getByRole('button', { name: `Rimuovi ${name} dai salvati` });
const mapsLinkIn = (scope: Locator, { name }: SavedItem) =>
  scope.getByRole('link', { name: `Apri ${name} su Maps` });
const detail = (page: Page) => page.getByRole('dialog');
const detailHeading = (page: Page, { name }: SavedItem) =>
  detail(page).getByRole('heading', { level: 2, name });
const websiteLink = (page: Page, { name }: SavedItem) =>
  detail(page).getByRole('link', { name: `Sito web di ${name}` });
const closeButton = (page: Page) => detail(page).getByRole('button', { name: 'Chiudi dettaglio' });
const sheet = (page: Page) => page.locator('mat-bottom-sheet-container');
const dialog = (page: Page) => page.locator('mat-dialog-container');
const categoryFilter = (page: Page, name: string) =>
  page.getByRole('listbox', { name: 'Filtra per categoria' }).getByRole('option', { name });
const regionFilters = (page: Page) => page.getByRole('listbox', { name: 'Filtra per regione' });
const regionFilter = (page: Page, name: string) =>
  regionFilters(page).getByRole('option', { name });
const announcement = (page: Page) => content(page).getByRole('status').first();
const notice = (page: Page) => page.locator('.app-toast');
// The array form also waits for a replaced notice to have left.
const noticeMessage = (page: Page) => page.locator('app-toast-snackbar .mat-mdc-snack-bar-label');
async function expectNotice(page: Page, message: string): Promise<void> {
  await expect(noticeMessage(page)).toHaveText([message]);
}
const undoButton = (page: Page) => page.getByRole('button', { name: 'Annulla' });
const loadError = (page: Page) => content(page).getByRole('alert');
const retryButton = (page: Page) => content(page).getByRole('button', { name: 'Riprova' });
const loadMoreButton = (page: Page) =>
  content(page).getByRole('button', { name: 'Carica altri elementi salvati' });
const nothingMatches = (page: Page) => content(page).getByText('Nessun elemento con questi filtri');

const sent = (requests: RecordedRequest[], method: string) =>
  requests.filter((request) => request.method === method && request.path.startsWith('saved-items'));

const listReply = (data: SavedItem[], total = data.length) => ({
  status: OK,
  contentType: 'application/json',
  headers: CORS,
  body: JSON.stringify({ data, total, limit: PAGE_SIZE, offset: 0 }),
});

const refusal = {
  status: SERVER_ERROR,
  contentType: 'application/json',
  headers: CORS,
  body: JSON.stringify({ message: 'Server error' }),
};

/** A server answer that is held back until the test has seen the state before it. */
function heldAnswer() {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  return { release, released };
}

async function onListRequest(
  page: Page,
  answer: (route: Route, offset: number) => Promise<void>,
): Promise<void> {
  await page.route(SAVED_LIST_URL, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    return answer(route, offset);
  });
}

interface SavedPageSetup {
  width?: number;
  /** Routes registered here take precedence over the fake backend's. */
  intercept?: () => Promise<void>;
}

async function openSaved(page: Page, { width = DESKTOP, intercept }: SavedPageSetup = {}) {
  const backend = await mockBackend(page);
  await intercept?.();
  await page.setViewportSize({ width, height: HEIGHT });
  await page.goto('/saved');
  // The shell moves focus to the page shortly after it loads, which would pull it out of a dialog.
  await expect(content(page)).toBeFocused();
  return backend;
}

async function openDetail(page: Page, item: SavedItem): Promise<void> {
  await openButton(page, item).click();
  // The heading takes focus once the surface is ready for keys and clicks.
  await expect(detailHeading(page, item)).toBeFocused();
}

// An assertion that something stayed the same passes at once if it runs before the app has redrawn.
async function redraw(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

/** Returns how far down the sheet's surface still is at the moment the finger has lifted. */
async function swipeDown(target: Locator): Promise<string> {
  return target.evaluate(
    (element, { x, distance }) => {
      const surface = element.closest<HTMLElement>('mat-bottom-sheet-container')!;
      const touchAt = (clientY: number) =>
        new Touch({ identifier: 0, target: element, clientX: x, clientY });
      const fire = (type: string, touches: Touch[]) =>
        element.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches }));

      fire('touchstart', [touchAt(0)]);
      fire('touchmove', [touchAt(distance)]);
      fire('touchend', []);
      return surface.style.translate;
    },
    { x: SWIPE_X_PX, distance: PAST_THE_SWIPE_THRESHOLD_PX },
  );
}

/** Keeps the sites that places link to off the network. */
async function fakeExternalSites(page: Page): Promise<void> {
  await page.context().route(EXTERNAL_SITES, (route) => route.fulfill({ body: 'external' }));
}

async function followInNewTab(page: Page, link: Locator): Promise<string> {
  const newTab = page.waitForEvent('popup');
  await link.click();
  const tab = await newTab;
  await tab.waitForLoadState();
  const address = tab.url();
  await tab.close();
  return address;
}

test.describe('Saved places', () => {
  for (const width of HEADING_WIDTHS) {
    test(`one heading names the page at ${width}px`, async ({ page }) => {
      await openSaved(page, { width });

      await expect(pageHeading(page)).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('main')).toHaveCount(1);
    });
  }

  test('a card shows the place and links to its map', async ({ page }) => {
    await openSaved(page);
    const osteria = card(page, OSTERIA);

    await expect(osteria.getByText('Ristorante')).toBeVisible();
    await expect(osteria.getByText('Friuli Venezia Giulia')).toBeVisible();
    await expect(osteria.getByText(OSTERIA.description)).toBeVisible();
    await expect(osteria.getByText(OSTERIA.address!)).toBeVisible();
    await expect(mapsLinkIn(osteria, OSTERIA)).toHaveAttribute('href', OSTERIA.mapsUrl!);
    await expect(mapsLinkIn(osteria, OSTERIA)).toHaveAttribute('target', '_blank');
    await expect(mapsLinkIn(osteria, OSTERIA)).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(mapsLinkIn(osteria, OSTERIA)).toHaveText('Maps');
  });

  test('the map link of a card opens a new tab and no detail', async ({ page }) => {
    await openSaved(page);
    await fakeExternalSites(page);

    const address = await followInNewTab(page, mapsLinkIn(card(page, OSTERIA), OSTERIA));

    expect(address).toBe(OSTERIA.mapsUrl);
    await redraw(page);
    await expect(detail(page)).toHaveCount(0);
  });

  test('the links of the detail open new tabs and leave it open', async ({ page }) => {
    await openSaved(page);
    await fakeExternalSites(page);
    await openDetail(page, OSTERIA);

    expect(await followInNewTab(page, mapsLinkIn(detail(page), OSTERIA))).toBe(OSTERIA.mapsUrl);
    expect(await followInNewTab(page, websiteLink(page, OSTERIA))).toBe(OSTERIA.website);

    await redraw(page);
    await expect(detail(page)).toBeVisible();
  });

  test('a card opens a dialog on desktop and a sheet on phones', async ({ page }) => {
    await openSaved(page);

    await openDetail(page, OSTERIA);
    await expect(dialog(page)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);

    await page.setViewportSize({ width: PHONE, height: HEIGHT });
    await openDetail(page, OSTERIA);
    await expect(sheet(page)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });

  for (const width of [PHONE, DESKTOP]) {
    test(`the detail shows everything about the place at ${width}px`, async ({ page }) => {
      await openSaved(page, { width });

      await openDetail(page, OSTERIA);

      await expect(detail(page)).toHaveAccessibleName(OSTERIA.name);
      await expect(detail(page).getByText('Ristorante')).toBeVisible();
      await expect(detail(page).getByText('Friuli Venezia Giulia')).toBeVisible();
      await expect(detail(page).getByText(OSTERIA.description)).toBeVisible();
      await expect(detail(page).getByText(OSTERIA.address!)).toBeVisible();
      await expect(detail(page).getByRole('img', { name: OSTERIA.name })).toHaveAttribute(
        'src',
        OSTERIA.imageUrl!,
      );
      await expect(mapsLinkIn(detail(page), OSTERIA)).toHaveAttribute('href', OSTERIA.mapsUrl!);
      await expect(mapsLinkIn(detail(page), OSTERIA)).toHaveText('Maps');
      await expect(websiteLink(page, OSTERIA)).toHaveAttribute('href', OSTERIA.website!);
      await expect(websiteLink(page, OSTERIA)).toHaveAttribute('target', '_blank');
      const declaredLanguage = await detail(page)
        .getByText(OSTERIA.description)
        .evaluate((element) => element.closest('[lang]')?.getAttribute('lang'));
      expect(declaredLanguage).toBe('it');
    });
  }

  test('the detail leaves out what the place does not have', async ({ page }) => {
    await openSaved(page);

    await openDetail(page, MUSEUM);

    await expect(detail(page).getByText(MUSEUM.description)).toBeVisible();
    await expect(detail(page).getByRole('img')).toHaveCount(0);
    await expect(websiteLink(page, MUSEUM)).toHaveCount(0);
  });

  const dismissals = [
    { gesture: 'Escape', dismiss: (page: Page) => page.keyboard.press('Escape') },
    { gesture: 'the close button', dismiss: (page: Page) => closeButton(page).click() },
    // The top corner is backdrop at every width.
    { gesture: 'a click outside', dismiss: (page: Page) => page.mouse.click(1, 1) },
  ];

  for (const width of [PHONE, DESKTOP]) {
    for (const { gesture, dismiss } of dismissals) {
      test(`${gesture} closes the detail at ${width}px and keeps the place`, async ({ page }) => {
        const { requests } = await openSaved(page, { width });
        await openDetail(page, OSTERIA);

        await dismiss(page);

        await expect(detail(page)).toHaveCount(0);
        await expect(openButton(page, OSTERIA)).toBeFocused();
        expect(sent(requests, 'DELETE')).toHaveLength(0);
      });
    }
  }

  test('a second press before the detail takes focus opens no second one', async ({ page }) => {
    await openSaved(page);

    await openButton(page, OSTERIA).evaluate((button: HTMLElement) => {
      button.click();
      button.click();
    });

    await expect(detailHeading(page, OSTERIA)).toBeFocused();
    await expect(dialog(page)).toHaveCount(1);
  });

  test('the detail can be opened again once it is closed', async ({ page }) => {
    await openSaved(page);
    await openDetail(page, OSTERIA);
    await page.keyboard.press('Escape');
    await expect(detail(page)).toHaveCount(0);

    await openDetail(page, MUSEUM);

    await expect(detail(page).getByText(MUSEUM.description)).toBeVisible();
  });

  for (const { change, from, to } of CROSSINGS) {
    test(`the detail stays usable when the window ${change}`, async ({ page }) => {
      await openSaved(page, { width: from });
      await openDetail(page, OSTERIA);

      await page.setViewportSize({ width: to, height: HEIGHT });
      await page.keyboard.press('Escape');

      await expect(detail(page)).toHaveCount(0);
      await expect(page.locator('[inert]')).toHaveCount(0);
      await expect(page.locator('html')).not.toHaveClass(/cdk-global-scrollblock/);
      await categoryFilter(page, 'Museo').click();
      await expect(card(page, MUSEUM)).toBeVisible();
      await expect(card(page, OSTERIA)).toHaveCount(0);
    });
  }

  test('Rimuovi on a card does not open the detail', async ({ page }) => {
    const { requests } = await openSaved(page);

    await removeIn(card(page, OSTERIA), OSTERIA).click();

    await expect(notice(page)).toContainText(`"${OSTERIA.name}" rimosso dai salvati`);
    await expect(card(page, OSTERIA)).toHaveCount(0);
    await expect(detail(page)).toHaveCount(0);
    expect(sent(requests, 'DELETE').map(({ path }) => path)).toEqual([`saved-items/${OSTERIA.id}`]);
  });

  for (const width of [PHONE, DESKTOP]) {
    test(`Rimuovi in the detail closes it and removes the place at ${width}px`, async ({
      page,
    }) => {
      const { requests } = await openSaved(page, { width });
      await openDetail(page, OSTERIA);

      await removeIn(detail(page), OSTERIA).click();

      await expect(detail(page)).toHaveCount(0);
      await expect(card(page, OSTERIA)).toHaveCount(0);
      await expect(notice(page)).toContainText(`"${OSTERIA.name}" rimosso dai salvati`);
      expect(sent(requests, 'DELETE').map(({ path }) => path)).toEqual([
        `saved-items/${OSTERIA.id}`,
      ]);
    });
  }

  test('the removal notice stays and Annulla restores', async ({ page }) => {
    const { requests } = await openSaved(page);
    await removeIn(card(page, OSTERIA), OSTERIA).click();
    await expect(card(page, OSTERIA)).toHaveCount(0);

    await page.waitForTimeout(OUTLASTS_A_TIMED_NOTICE_MS);
    await expect(notice(page)).toBeVisible();
    await undoButton(page).click();

    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    expect(sent(requests, 'POST')).toHaveLength(1);
  });

  test('closing the removal notice keeps the place removed', async ({ page }) => {
    const { requests } = await openSaved(page);
    await removeIn(card(page, OSTERIA), OSTERIA).click();

    await page.getByRole('button', { name: 'Chiudi notifica' }).click();

    await expect(notice(page)).toHaveCount(0);
    await expect(card(page, OSTERIA)).toHaveCount(0);
    expect(sent(requests, 'POST')).toHaveLength(0);
  });

  test('a removal the server refuses brings the place back', async ({ page }) => {
    const answer = heldAnswer();
    await openSaved(page, {
      intercept: () =>
        page.route(SAVED_ITEM_URL, async (route) => {
          await answer.released;
          await route.fulfill(refusal);
        }),
    });

    await removeIn(card(page, OSTERIA), OSTERIA).click();
    await expect(card(page, OSTERIA)).toHaveCount(0);
    answer.release();

    await expect(card(page, OSTERIA)).toBeVisible();
    await expectNotice(page, `Impossibile rimuovere "${OSTERIA.name}" dai salvati`);
    await expect(undoButton(page)).toHaveCount(0);
  });

  test('a late refusal keeps the "Annulla" of a newer removal', async ({ page }) => {
    const answer = heldAnswer();
    await openSaved(page, {
      intercept: () =>
        page.route(SAVED_ITEM_URL, async (route) => {
          if (!route.request().url().endsWith(OSTERIA.id)) return route.fallback();
          await answer.released;
          await route.fulfill(refusal);
        }),
    });
    await removeIn(card(page, OSTERIA), OSTERIA).click();
    await removeIn(card(page, MUSEUM), MUSEUM).click();
    await expectNotice(page, `"${MUSEUM.name}" rimosso dai salvati`);

    answer.release();

    await expectNotice(
      page,
      `Impossibile rimuovere "${OSTERIA.name}" dai salvati. "${MUSEUM.name}" rimosso dai salvati.`,
    );
    await undoButton(page).click();
    await expect(card(page, MUSEUM)).toBeVisible();
    await expect(card(page, OSTERIA)).toBeVisible();
  });

  test('an undo the server refuses takes the place away again', async ({ page }) => {
    const answer = heldAnswer();
    await openSaved(page, {
      intercept: () =>
        page.route(SAVED_LIST_URL, async (route) => {
          if (route.request().method() !== 'POST') return route.fallback();
          await answer.released;
          await route.fulfill(refusal);
        }),
    });
    await removeIn(card(page, OSTERIA), OSTERIA).click();

    await undoButton(page).click();
    await expect(card(page, OSTERIA)).toBeVisible();
    answer.release();

    await expect(card(page, OSTERIA)).toHaveCount(0);
    await expectNotice(page, `Impossibile ripristinare "${OSTERIA.name}"`);
  });

  test('a category filter narrows the list and announces the count', async ({ page }) => {
    await openSaved(page);
    await expect(announcement(page)).toHaveText('2 elementi salvati');

    await categoryFilter(page, 'Museo').click();

    await expect(categoryFilter(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
    await expect(card(page, MUSEUM)).toBeVisible();
    await expect(card(page, OSTERIA)).toHaveCount(0);
    await expect(announcement(page)).toHaveText('1 elemento salvato nella categoria Museo');

    await categoryFilter(page, 'Tutti').click();
    await expect(card(page, OSTERIA)).toBeVisible();
  });

  test('pressing the selected filter again keeps it selected', async ({ page }) => {
    await openSaved(page);
    await expect(categoryFilter(page, 'Tutti')).toHaveAttribute('aria-selected', 'true');

    await categoryFilter(page, 'Tutti').click();
    await redraw(page);
    await expect(categoryFilter(page, 'Tutti')).toHaveAttribute('aria-selected', 'true');
    await categoryFilter(page, 'Museo').click();
    await categoryFilter(page, 'Museo').click();
    await redraw(page);

    await expect(categoryFilter(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
    await expect(card(page, MUSEUM)).toBeVisible();
    await expect(card(page, OSTERIA)).toHaveCount(0);
  });

  test('places from one region get no region filter', async ({ page }) => {
    await openSaved(page);
    await expect(categoryFilter(page, 'Tutti')).toBeVisible();

    await expect(regionFilters(page)).toHaveCount(0);
  });

  test('a region filter narrows the list and drops the region from the cards', async ({ page }) => {
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route) => route.fulfill(listReply([OSTERIA, TUSCAN_PLACE]))),
    });
    await expect(card(page, TUSCAN_PLACE).getByText('Toscana')).toBeVisible();

    await regionFilter(page, 'Toscana').click();

    await expect(card(page, OSTERIA)).toHaveCount(0);
    await expect(card(page, TUSCAN_PLACE)).toBeVisible();
    await expect(card(page, TUSCAN_PLACE).getByText('Toscana')).toHaveCount(0);
    await regionFilter(page, 'Toscana').click();
    await redraw(page);
    await expect(regionFilter(page, 'Toscana')).toHaveAttribute('aria-selected', 'true');
    await regionFilter(page, 'Tutte').click();
    await expect(card(page, OSTERIA)).toBeVisible();
  });

  test('filters that match nothing can be reset', async ({ page }) => {
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route) => route.fulfill(listReply([OSTERIA, TUSCAN_PLACE]))),
    });
    await categoryFilter(page, 'Luogo').click();
    await regionFilter(page, 'Friuli Venezia Giulia').click();
    await expect(nothingMatches(page)).toBeVisible();

    await content(page).getByRole('button', { name: 'Azzera filtri' }).click();

    await expect(categoryFilter(page, 'Tutti')).toHaveAttribute('aria-selected', 'true');
    await expect(regionFilter(page, 'Tutte')).toHaveAttribute('aria-selected', 'true');
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(card(page, TUSCAN_PLACE)).toBeVisible();
  });

  test('removing the last place of a filtered category offers to reset', async ({ page }) => {
    await openSaved(page);
    await categoryFilter(page, 'Museo').click();

    await removeIn(card(page, MUSEUM), MUSEUM).click();

    await expect(nothingMatches(page)).toBeVisible();
    await undoButton(page).click();
    await expect(categoryFilter(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
    await expect(card(page, MUSEUM)).toBeVisible();
  });

  test('an empty collection invites to the chat', async ({ page }) => {
    await openSaved(page, {
      intercept: () => onListRequest(page, (route) => route.fulfill(listReply([]))),
    });
    await expect(
      content(page).getByRole('heading', { name: 'Non hai ancora salvato nulla' }),
    ).toBeVisible();

    await content(page).getByRole('link', { name: 'Vai alla chat' }).click();

    await expect(page).toHaveURL('/');
  });

  test('a load in progress shows placeholders and says so', async ({ page }) => {
    const answer = heldAnswer();
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, async (route) => {
          await answer.released;
          await route.fallback();
        }),
    });

    await expect(announcement(page)).toHaveText('Caricamento elementi salvati…');
    await expect(content(page).locator('app-skeleton').first()).toBeVisible();
    answer.release();
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(content(page).locator('app-skeleton')).toHaveCount(0);
  });

  test('a failed load keeps offering a retry until one succeeds', async ({ page }) => {
    let attempts = 0;
    let isServerDown = true;
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route) => {
          attempts++;
          return isServerDown ? route.fulfill(refusal) : route.fallback();
        }),
    });
    await expect(loadError(page)).toContainText('Impossibile caricare i salvati');
    // The page may have asked more than once by now, as the region list arrives after the start.
    await page.waitForLoadState('networkidle');
    const attemptsOnArrival = attempts;

    await retryButton(page).click();
    await expect.poll(() => attempts).toBe(attemptsOnArrival + 1);
    await expect(loadError(page)).toBeVisible();

    isServerDown = false;
    await retryButton(page).click();
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(loadError(page)).toHaveCount(0);
  });

  test('Carica altri adds the next page', async ({ page }) => {
    const offsets: number[] = [];
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route, offset) => {
          offsets.push(offset);
          return route.fulfill(listReply([offset === 0 ? OSTERIA : MUSEUM], 2));
        }),
    });

    await loadMoreButton(page).click();

    await expect(card(page, MUSEUM)).toBeVisible();
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(loadMoreButton(page)).toHaveCount(0);
    // The first page may have been asked for more than once, the next one only after what is shown.
    expect(offsets.filter((offset) => offset > 0)).toEqual([1]);
  });

  test('a next page that fails can be asked for again', async ({ page }) => {
    const answer = heldAnswer();
    let nextPageRequests = 0;
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, async (route, offset) => {
          if (offset === 0) return route.fulfill(listReply([OSTERIA], 2));
          nextPageRequests++;
          if (nextPageRequests > 1) return route.fulfill(listReply([MUSEUM], 2));
          await answer.released;
          await route.fulfill(refusal);
        }),
    });

    await loadMoreButton(page).click();
    await expect(content(page).getByText('Caricamento…')).toBeVisible();
    await expect(loadMoreButton(page)).toHaveCount(0);
    answer.release();

    await expectNotice(page, 'Impossibile caricare altri elementi');
    await expect(card(page, OSTERIA)).toBeVisible();
    await loadMoreButton(page).click();
    await expect(card(page, MUSEUM)).toBeVisible();
  });
});

test.describe('Saved places on a touch screen', () => {
  test.use({ hasTouch: true });

  test('swiping the sheet down closes it and keeps the place', async ({ page }) => {
    const { requests } = await openSaved(page, { width: PHONE });
    await openDetail(page, OSTERIA);

    const restingPlace = await swipeDown(detailHeading(page, OSTERIA));

    // Left down, so that the sheet slides out from under the finger instead of jumping back first.
    expect(restingPlace).toBe(`0px ${PAST_THE_SWIPE_THRESHOLD_PX}px`);
    await expect(sheet(page)).toHaveCount(0);
    await expect(card(page, OSTERIA)).toBeVisible();
    expect(sent(requests, 'DELETE')).toHaveLength(0);
  });
});
