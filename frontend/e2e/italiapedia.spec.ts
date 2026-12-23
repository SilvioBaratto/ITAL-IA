import { expect, test, type Locator, type Page } from '@playwright/test';
import type { PointOfInterest } from '../src/app/models/poi.model';
import { mockBackend, POI_PAGE_SIZE, type RecordedRequest } from './support/mock-backend';
import { COMUNI, POI_CATALOGUE, POIS, REGIONS } from './support/mock-data';

const DESKTOP = 1440;
const EXPANDED = 1000;
const MEDIUM = 700;
const PHONE = 390;
const NARROWEST = 360;
const HEIGHT = 844;
const DRAG_DISTANCE_PX = 300;
const NUMBERS_FAILURE = 'Impossibile caricare i numeri di questa regione';
const MIN_TARGET_PX = 48;
// The detail page gives each similar place a slot of 11rem.
const SIMILAR_SLOT_PX = 176;
const WHEEL_DISTANCE_PX = 300;
const DRAG_STEPS = 10;
const OK = 200;
const SERVER_ERROR = 500;
const PREVIEW_SIZE = 6;
const HERO_NUMBER_COUNT = 2;
const LANDING_PATH = '/italiapedia';
const FRIULI = 'Friuli Venezia Giulia';
const REGION_PATH = '/italiapedia/friuli-venezia-giulia';
const NEAR_TRIESTE = { latitude: 45.65, longitude: 13.77 };
const CORS = { 'access-control-allow-origin': '*' };
const REGIONS_URL = /\/api\/v1\/regions$/;
const STATS_URL = /\/api\/v1\/poi\/stats(\?.*)?$/;
const PLACE_LIST_URL = /\/api\/v1\/poi\?/;
const BROKEN_PHOTOS = /\/assets\/regions\/(toscana|friuli-venezia-giulia)\.webp$/;
const CATEGORY_COUNT = new Set(POI_CATALOGUE.map((poi) => poi.category)).size;
const COMUNI_URL = /\/api\/v1\/comuni\?/;
const NEAREST_URL = /\/api\/v1\/comuni\/nearest\?/;
const [TRIESTE, UDINE, LONG_COMUNE] = COMUNI;
const RESTAURANTS = POI_CATALOGUE.filter((poi) => poi.category === 'RESTAURANT');
// The one place of the category that its first page leaves out.
const LAST_RESTAURANT = RESTAURANTS[RESTAURANTS.length - 1].name;
const END_OF_RESTAURANTS = `${RESTAURANTS.length} risultati — nessun altro da mostrare`;
const UDINE_PLACE_COUNT = POI_CATALOGUE.filter((poi) => poi.comuneId === UDINE.id).length;
const MUSEUM_COUNT = POI_CATALOGUE.filter((poi) => poi.category === 'MUSEUM').length;
const ROME = { latitude: 41.9, longitude: 12.5 };
// Long enough for a request that should not be made to have been made.
const SETTLE_MS = 500;
// Far enough to move the page, not so far that the first section leaves the screen.
const SCROLLED_PX = 200;

// The second place already has a comune of over 40 characters; its name is made as long.
const LONG_PLACE: PointOfInterest = {
  ...POIS[1],
  name: 'Antichissima Osteria della Vecchia Filanda e del Mulino di Sopra',
};
const LONG_PLACE_COMUNE = `${LONG_PLACE.comune!.name} (${LONG_PLACE.comune!.province})`;

// The first place has every field its page can show; the second has no website and no photo.
const [PLACE, PLACE_WITHOUT_WEBSITE, OTHER_PLACE] = POIS;
const PLACE_PATH = `${REGION_PATH}/${PLACE.id}`;
const BARE_PLACE: PointOfInterest = {
  ...PLACE,
  address: null,
  mapsUrl: null,
  websiteUrl: null,
  imageUrl: null,
  description: null,
};
// What the fake backend offers as places like another one.
const SIMILAR_COUNT = 3;
const PLACE_FAILURE = 'Impossibile caricare il punto di interesse';
const SIMILAR_FAILURE = 'Impossibile caricare i luoghi simili';
const PLACE_URL = new RegExp(`/api/v1/poi/${PLACE.id}$`);
const SIMILAR_URL = new RegExp(`/api/v1/poi/${PLACE.id}/related$`);
// Without a query, which the request for the list has: only saving matches.
const SAVE_URL = /\/api\/v1\/saved-items$/;
const SAVED_ITEM_URL = /\/api\/v1\/saved-items\/[^/?]+$/;
const PLACE_PHOTO = new RegExp(`${PLACE.imageUrl}$`);
const EXTERNAL_SITES = /^https:\/\/(maps\.)?example\.com\//;

test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

const root = (page: Page) => page.locator('html');
const content = (page: Page) => page.locator('#main-content');
const landing = (page: Page) => page.locator('app-italiapedia-landing');
const pageHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Italiapedia' });
const hero = (page: Page) => page.getByRole('region', { name: FRIULI });
const heroHeading = (page: Page) => hero(page).getByRole('heading', { level: 2, name: FRIULI });
const heroSkeletons = (page: Page) => hero(page).locator('app-skeleton');
const heroCategories = (page: Page) => hero(page).getByText('categorie');
const heroPlaces = (page: Page) => hero(page).getByText(/^\d+ luoghi$/);
const numbersFailure = (page: Page) => hero(page).getByRole('alert');
const retryNumbers = (page: Page) => hero(page).getByRole('button', { name: 'Riprova' });
const exploreLink = (page: Page) => page.getByRole('link', { name: `Esplora ${FRIULI}` });
const northRow = (page: Page) => page.getByRole('region', { name: 'Regioni del Nord' });
const friuliCard = (page: Page) => northRow(page).getByRole('link', { name: FRIULI });
const comingSoon = (page: Page, name: string) =>
  page.getByRole('group', { name: `${name} — In arrivo` });
const photoIn = (card: Locator) => card.locator('img');
const loadingStatus = (page: Page, text: string) =>
  landing(page).getByRole('status').filter({ hasText: text });
const breadcrumb = (page: Page) => page.getByRole('navigation', { name: 'Percorso' });
const placeCard = (page: Page, name: string) =>
  page.getByRole('link').filter({ has: page.getByRole('heading', { level: 3, name }) });
const regionPage = (page: Page) => page.locator('app-italiapedia-region');
const regionHeader = (page: Page, name = FRIULI) => page.getByRole('region', { name, exact: true });
const headerSkeletons = (page: Page) => regionHeader(page).locator('app-skeleton');
const places = (scope: Page | Locator) => scope.getByRole('heading', { level: 3 });
const categorySection = (page: Page, label: string) =>
  page.getByRole('region', { name: label, exact: true });
const categoryChips = (page: Page) => page.getByRole('listbox', { name: 'Categorie' });
const categoryChip = (page: Page, label: string) =>
  categoryChips(page).getByRole('option', { name: new RegExp(`^${label}`) });
const resultsAnnouncement = (page: Page) =>
  regionPage(page)
    .getByRole('status')
    .filter({ hasText: /^\s*\d+ risultati\s*$/ });
const nothingFound = (page: Page) => regionPage(page).getByText(/Nessun punto di interesse/);
const failure = (page: Page, text: string) =>
  regionPage(page).getByRole('alert').filter({ hasText: text });
const retry = (page: Page, what: string) =>
  page.getByRole('button', { name: `Riprova a caricare ${what}` });
const comuneField = (page: Page) => page.getByRole('combobox', { name: 'Comune' });
const comuneList = (page: Page) => page.getByRole('listbox', { name: 'Comune' });
const comuneOptions = (page: Page) => comuneList(page).getByRole('option');
const comuneOption = (page: Page, name: string) => comuneList(page).getByRole('option', { name });
const clearComune = (page: Page) => page.getByRole('button', { name: 'Rimuovi il filtro comune' });
const loadMoreButton = (page: Page) => page.getByRole('button', { name: 'Carica altri' });
const locationChip = (page: Page) =>
  regionPage(page).getByRole('status').filter({ hasText: 'La tua zona' });
const removeLocationFilter = (page: Page) =>
  page.getByRole('button', { name: 'Rimuovi filtro posizione e mostra tutta la regione' });
const locationBanner = (page: Page) =>
  regionPage(page).getByRole('status').filter({ hasText: 'Sei vicino a' });
const ignoreSuggestion = (page: Page) => page.getByRole('button', { name: 'Ignora suggerimento' });
const landingCrumb = (page: Page) => breadcrumb(page).getByRole('link', { name: 'Italiapedia' });
const sectionFailure = (section: Locator) => section.getByRole('alert');
const scrollTopOf = (target: Locator) => () => target.evaluate((element) => element.scrollTop);
const placePage = (page: Page) => page.locator('app-italiapedia-poi');
const mainHeadings = (page: Page) => placePage(page).getByRole('heading', { level: 1 });
const placeHeading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
const placeFailures = (page: Page) => placePage(page).getByRole('alert');
const placeSkeletons = (page: Page) => placePage(page).locator('app-skeleton');
const placeLoadingStatus = (page: Page) =>
  placePage(page).getByRole('status').filter({ hasText: 'Caricamento' });
const placeSection = (page: Page, name: string) =>
  placePage(page).getByRole('region', { name, exact: true });
const placePhoto = (page: Page, name: string) => placePage(page).getByRole('img', { name });
const placeActions = (page: Page) => page.getByRole('group', { name: 'Azioni' });
// Exact, so that each name is pinned to start with the text on the button.
const mapsLink = (page: Page) =>
  page.getByRole('link', { name: 'Apri in Maps (nuova finestra)', exact: true });
const websiteLink = (page: Page) =>
  page.getByRole('link', { name: 'Sito web (nuova finestra)', exact: true });
const saveButton = (page: Page) => page.getByRole('button', { name: /^Salva(to)?$/ });
const actionBar = (page: Page) => page.getByTestId('poi-action-bar');
const navBar = (page: Page) => page.getByTestId('nav-bar');
const similarPlaces = (page: Page) =>
  page.getByRole('region', { name: 'Punti di interesse simili' });
const similarHeading = (page: Page) => page.getByRole('heading', { name: `Simili in ${FRIULI}` });
const notice = (page: Page) => page.locator('app-toast-snackbar .mat-mdc-snack-bar-label');
const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });

interface PageSetup {
  path?: string;
  width?: number;
  /** Routes registered here take precedence over the fake backend's. */
  intercept?: () => Promise<void>;
}

async function open(
  page: Page,
  { path = LANDING_PATH, width = DESKTOP, intercept }: PageSetup = {},
): Promise<{ requests: RecordedRequest[] }> {
  const backend = await mockBackend(page);
  await intercept?.();
  await page.setViewportSize({ width, height: HEIGHT });
  await page.goto(path);
  // The shell moves focus to the page shortly after it loads, which would pull it off a row.
  await expect(content(page)).toBeFocused();
  return backend;
}

const answerWith =
  (page: Page, url: RegExp, payload: unknown, status = OK) =>
  () =>
    page.route(url, (route) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(payload),
      }),
    );

async function box(target: Locator) {
  return (await target.boundingBox())!;
}

const sidewaysOverflow = (target: Locator) =>
  target.evaluate((element) => element.scrollWidth - element.clientWidth);

const scrolledSideways = (target: Locator) => () =>
  target.evaluate((element) => element.scrollLeft);

/** Collects what Angular writes to the console under an error code, warnings included. */
function angularMessages(page: Page): string[] {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('NG0')) messages.push(message.text());
  });
  return messages;
}

/** Waits for the browser to report a photo as its largest paint, which is when Angular judges it. */
const largestPaintOfAPhoto = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        new PerformanceObserver((list, observer) => {
          const paints = list.getEntries() as (PerformanceEntry & { element?: Element })[];
          if (!paints.some((paint) => paint.element?.tagName === 'IMG')) return;
          observer.disconnect();
          resolve();
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      }),
  );

const namesOfPhotosInView = (row: Locator) =>
  row.evaluate((element) => {
    const { right } = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll('img'))
      .filter((photo) => photo.getBoundingClientRect().left < right)
      .map((photo) => photo.alt);
  });

const namesOfPhotosFetchedFirst = (page: Page) =>
  landing(page)
    .locator('img[fetchpriority="high"]')
    .evaluateAll((photos) => photos.map((photo) => photo.getAttribute('alt')));

/** Makes the first `failures` requests for the numbers fail; later ones reach the fake backend. */
const failingNumbers = (page: Page, failures: number) => async () => {
  let remaining = failures;
  await page.route(STATS_URL, (route) => {
    if (remaining === 0) return route.fallback();
    remaining -= 1;
    return route.fulfill({ status: SERVER_ERROR, headers: CORS });
  });
};

/**
 * A server error on the requests for `url` that `affects` picks, from `start` until `end`.
 * `refused` counts the requests that got it.
 */
function outage(
  page: Page,
  url: RegExp,
  affects: (query: URLSearchParams) => boolean = () => true,
) {
  let ongoing = true;
  let count = 0;
  return {
    start: () =>
      page.route(url, (route) => {
        if (!ongoing || !affects(new URL(route.request().url()).searchParams)) {
          return route.fallback();
        }
        count += 1;
        return route.fulfill({ status: SERVER_ERROR, headers: CORS });
      }),
    end: () => {
      ongoing = false;
    },
    refused: () => count,
  };
}

/** Takes away what loads the next page on its own, so that only the button can. */
const withoutAutomaticLoading = (page: Page) => () =>
  page.addInitScript(() => {
    window.IntersectionObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    } as unknown as typeof IntersectionObserver;
  });

const requestFor = (page: Page, ...parts: string[]) =>
  page.waitForRequest((request) => parts.every((part) => request.url().includes(part)));

async function openRegion(page: Page, query = '', setup: Omit<PageSetup, 'path'> = {}) {
  return open(page, { ...setup, path: `${REGION_PATH}${query}` });
}

async function pickComune(page: Page, name: string): Promise<void> {
  await comuneField(page).fill(name);
  await comuneOption(page, name).click();
  await expect(comuneField(page)).toHaveValue(name);
}

async function shareLocation(page: Page, position = NEAR_TRIESTE): Promise<void> {
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation(position);
}

test('the landing page has a heading before data arrives', async ({ page }) => {
  // Left unanswered, so that the numbers never arrive.
  await open(page, { intercept: () => page.route(STATS_URL, () => {}) });

  await expect(pageHeading(page)).toBeVisible();
  await expect(heroHeading(page)).toBeVisible();
  await expect(page).toHaveTitle('Italiapedia');
  await expect(heroSkeletons(page)).toHaveCount(HERO_NUMBER_COUNT);
});

test('the hero counts the places and categories of the featured region', async ({ page }) => {
  await open(page);

  await expect(hero(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();
  await expect(hero(page).getByText(`${CATEGORY_COUNT} categorie`)).toBeVisible();
  await expect(heroSkeletons(page)).toHaveCount(0);
});

test('numbers that cannot be loaded are not shown as zero, and the region still opens', async ({
  page,
}) => {
  await open(page, { intercept: answerWith(page, STATS_URL, {}, SERVER_ERROR) });

  await expect(numbersFailure(page)).toHaveText(NUMBERS_FAILURE);
  await expect(heroPlaces(page)).toHaveCount(0);
  await expect(heroCategories(page)).toHaveCount(0);
  await expect(heroSkeletons(page)).toHaveCount(0);
  await exploreLink(page).click();

  await expect(page).toHaveURL(REGION_PATH);
});

test('Riprova asks for the numbers again, as often as it takes', async ({ page }) => {
  await open(page, { intercept: failingNumbers(page, 2) });
  await expect(numbersFailure(page)).toBeVisible();

  const failedAgain = page.waitForResponse(STATS_URL);
  await retryNumbers(page).click();
  await failedAgain;
  await expect(numbersFailure(page)).toBeVisible();
  await retryNumbers(page).click();

  await expect(heroPlaces(page)).toHaveText(`${POI_CATALOGUE.length} luoghi`);
  await expect(numbersFailure(page)).toHaveCount(0);
  await expect(retryNumbers(page)).toHaveCount(0);
});

for (const width of [PHONE, MEDIUM, EXPANDED, DESKTOP]) {
  test(`at ${width}px the photos in view, and only those, are fetched first`, async ({ page }) => {
    const messages = angularMessages(page);
    await open(page, { width });
    await largestPaintOfAPhoto(page);

    const inView = await namesOfPhotosInView(northRow(page));
    expect(await namesOfPhotosFetchedFirst(page)).toEqual(inView);
    expect(messages).toEqual([]);
  });
}

test('the photos keep their priority when the regions come back in another order', async ({
  page,
}) => {
  const messages = angularMessages(page);
  const byName = [...REGIONS].sort((first, second) => first.name.localeCompare(second.name));
  let answer = () => {};
  const rendered = new Promise<void>((resolve) => (answer = resolve));
  await open(page, {
    width: PHONE,
    intercept: () =>
      page.route(REGIONS_URL, async (route) => {
        await rendered;
        await route.fulfill({ json: byName, headers: CORS });
      }),
  });
  await largestPaintOfAPhoto(page);

  answer();

  await expect(photoIn(northRow(page)).first()).toHaveAttribute('alt', 'Emilia-Romagna');
  expect(messages).toEqual([]);
});

test('the card of a region with content opens the region', async ({ page }) => {
  await open(page);

  await friuliCard(page).click();

  await expect(page).toHaveURL(REGION_PATH);
});

test('a region without content is not a link', async ({ page }) => {
  await open(page);
  const tuscany = comingSoon(page, 'Toscana');

  await expect(landing(page).getByRole('link', { name: /Toscana/ })).toHaveCount(0);
  await expect(tuscany).toHaveAttribute('aria-disabled', 'true');
  await expect(tuscany.getByText('In arrivo')).toBeVisible();
  // Playwright holds a click back from anything marked as disabled.
  await tuscany.click({ force: true });

  await expect(tuscany).toBeFocused();
  await expect(page).toHaveURL(LANDING_PATH);
});

test('a region photo that cannot be loaded leaves a plain card that still works', async ({
  page,
}) => {
  await open(page, {
    intercept: () => page.route(BROKEN_PHOTOS, (route) => route.abort()),
  });
  // Lazy photos are only asked for once their card is near the screen.
  await friuliCard(page).scrollIntoViewIfNeeded();

  await expect(photoIn(friuliCard(page))).toHaveCount(0);
  await expect(photoIn(comingSoon(page, 'Toscana'))).toHaveCount(0);
  await expect(photoIn(comingSoon(page, 'Umbria'))).toHaveCount(1);
  await friuliCard(page).click();

  await expect(page).toHaveURL(REGION_PATH);
});

test('a row of regions scrolls sideways with the wheel', async ({ page }) => {
  await open(page);

  await northRow(page).hover();
  await page.mouse.wheel(0, WHEEL_DISTANCE_PX);

  await expect.poll(scrolledSideways(northRow(page))).toBeGreaterThan(0);
});

test('a row of regions scrolls sideways when dragged', async ({ page }) => {
  await open(page);
  const { x, y, width, height } = await box(northRow(page));

  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y + height / 2, { steps: DRAG_STEPS });
  await page.mouse.up();

  await expect.poll(scrolledSideways(northRow(page))).toBeGreaterThan(0);
});

test('a row dragged by the card of a region scrolls without opening it', async ({ page }) => {
  await open(page);
  await friuliCard(page).scrollIntoViewIfNeeded();
  const start = await scrolledSideways(northRow(page))();
  const { x, y, width, height } = await box(friuliCard(page));

  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + DRAG_DISTANCE_PX, y + height / 2, { steps: DRAG_STEPS });
  await page.mouse.up();

  await expect.poll(scrolledSideways(northRow(page))).toBeLessThan(start - DRAG_DISTANCE_PX / 2);
  await expect(page).toHaveURL(LANDING_PATH);
});

test('after a row is dragged, Enter on a card still opens its region', async ({ page }) => {
  await open(page);
  await friuliCard(page).scrollIntoViewIfNeeded();
  const { x, y, width, height } = await box(friuliCard(page));
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + DRAG_DISTANCE_PX, y + height / 2, { steps: DRAG_STEPS });
  await page.mouse.up();

  await friuliCard(page).press('Enter');

  await expect(page).toHaveURL(REGION_PATH);
});

test('a row of regions is reached with Tab and scrolls with the arrow keys', async ({ page }) => {
  await open(page);

  // Tab rather than `focus()`, which would also reach a row that is out of the tab order.
  await exploreLink(page).focus();
  await page.keyboard.press('Tab');
  await expect(northRow(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');

  await expect.poll(scrolledSideways(northRow(page))).toBeGreaterThan(0);
});

test('the landing page does not scroll sideways at 360px', async ({ page }) => {
  await open(page, { width: NARROWEST });
  await expect(exploreLink(page)).toBeVisible();
  await expect(comingSoon(page, 'Sardegna')).toBeAttached();

  expect(await sidewaysOverflow(landing(page))).toBe(0);
  expect(await sidewaysOverflow(root(page))).toBe(0);
});

test('with no region to feature, the hero shows that it is loading', async ({ page }) => {
  const withoutContent = REGIONS.map((region) => ({ ...region, hasKB: false }));
  await open(page, { intercept: answerWith(page, REGIONS_URL, withoutContent) });

  await expect(loadingStatus(page, 'Caricamento regione in evidenza')).toBeVisible();
  await expect(pageHeading(page)).toBeVisible();
  await expect(exploreLink(page)).toHaveCount(0);
});

test('with no regions at all, the rows show that they are loading', async ({ page }) => {
  await open(page, { intercept: answerWith(page, REGIONS_URL, []) });

  await expect(loadingStatus(page, 'Caricamento delle regioni')).toBeVisible();
});

test('a location already shared is looked up as the landing page opens', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(NEAR_TRIESTE);

  const { requests } = await open(page);

  await expect.poll(() => requests.map((request) => request.path)).toContain('comuni/nearest');
});

test('a location not yet shared is not asked for', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => {
      document.documentElement.dataset['locationAsked'] = 'true';
    };
  });

  await open(page);
  await expect(friuliCard(page)).toBeAttached();

  await expect(root(page)).not.toHaveAttribute('data-location-asked');
});

test('the breadcrumb of a region leads back to the landing page', async ({ page }) => {
  await open(page, { path: REGION_PATH });
  const trail = breadcrumb(page);
  const back = trail.getByRole('link', { name: 'Italiapedia' });

  await expect(trail.getByText(FRIULI)).toHaveAttribute('aria-current', 'page');
  await expect(trail).not.toHaveAttribute('tabindex');
  // Rounded: layout at a fractional offset reports 48px as 47.999998.
  expect(Math.round((await box(back)).height)).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  await back.click();

  await expect(page).toHaveURL(LANDING_PATH);
});

test('a long name is cut short in the breadcrumb of a phone', async ({ page }) => {
  const longName = 'Friuli Venezia Giulia e Territori del Confine Orientale';
  const renamed = REGIONS.map((region) =>
    region.name === FRIULI ? { ...region, name: longName } : region,
  );
  await open(page, {
    path: REGION_PATH,
    width: NARROWEST,
    intercept: answerWith(page, REGIONS_URL, renamed),
  });
  const current = breadcrumb(page).getByText(longName);
  await expect(current).toBeVisible();

  const { x, width } = await box(current);
  expect(x + width).toBeLessThanOrEqual(NARROWEST);
  expect(await sidewaysOverflow(current)).toBeGreaterThan(0);
  expect(await sidewaysOverflow(breadcrumb(page))).toBe(0);
});

test('a place card fits long names on a phone and opens the place', async ({ page }) => {
  const onlyTheLongPlace = { data: [LONG_PLACE], total: 1, limit: PREVIEW_SIZE, offset: 0 };
  await open(page, {
    path: REGION_PATH,
    width: NARROWEST,
    intercept: answerWith(page, PLACE_LIST_URL, onlyTheLongPlace),
  });
  const card = placeCard(page, LONG_PLACE.name).first();

  await expect(card.getByText(LONG_PLACE_COMUNE)).toBeVisible();
  await expect(card.getByText(LONG_PLACE.address!)).toBeVisible();
  await expect(card.getByText(LONG_PLACE.description!)).toBeVisible();
  const { x, width } = await box(card);
  expect(x + width).toBeLessThanOrEqual(NARROWEST);
  expect(await sidewaysOverflow(card)).toBe(0);
  expect(await sidewaysOverflow(page.locator('app-italiapedia-region'))).toBe(0);
  await card.click();

  await expect(page).toHaveURL(`${REGION_PATH}/${LONG_PLACE.id}`);
});

test('a place card keeps a long comune inside its slot among similar places', async ({ page }) => {
  await open(page, { path: `${REGION_PATH}/${POIS[0].id}` });
  const card = placeCard(page, POIS[1].name);
  await card.scrollIntoViewIfNeeded();

  expect((await box(card)).width).toBeLessThanOrEqual(SIMILAR_SLOT_PX);
  expect(await sidewaysOverflow(card)).toBe(0);
});

test('while the numbers are on their way, a region does not claim to have nothing', async ({
  page,
}) => {
  // Left unanswered, so that the numbers never arrive.
  await openRegion(page, '', { intercept: () => page.route(STATS_URL, () => {}) });

  await expect(headerSkeletons(page)).toHaveCount(HERO_NUMBER_COUNT);
  await expect(
    regionPage(page).getByRole('status').filter({ hasText: 'Caricamento' }),
  ).toBeVisible();
  await expect(nothingFound(page)).toHaveCount(0);
  await expect(resultsAnnouncement(page)).toHaveCount(0);
});

test('a region counts its places and categories in its header', async ({ page }) => {
  await openRegion(page);

  await expect(regionHeader(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();
  await expect(regionHeader(page).getByText(`${CATEGORY_COUNT} categorie`)).toBeVisible();
  await expect(headerSkeletons(page)).toHaveCount(0);
  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
  await expect(places(categorySection(page, 'Museo'))).toHaveCount(MUSEUM_COUNT);
});

test('numbers of a region that cannot be loaded are said to be missing, and asked again', async ({
  page,
}) => {
  const numbers = outage(page, STATS_URL);
  await openRegion(page, '', { intercept: numbers.start });

  await expect(failure(page, NUMBERS_FAILURE)).toBeVisible();
  await expect(regionHeader(page).getByText(/\d+ (luoghi|categorie)/)).toHaveCount(0);
  await expect(headerSkeletons(page)).toHaveCount(0);
  await expect(nothingFound(page)).toHaveCount(0);
  await expect(resultsAnnouncement(page)).toHaveCount(0);
  numbers.end();
  await retry(page, 'i numeri').click();

  await expect(regionHeader(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();
  await expect(failure(page, NUMBERS_FAILURE)).toHaveCount(0);
  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
});

test('a comune whose numbers fail does not keep the counts of the whole region', async ({
  page,
}) => {
  const numbers = outage(page, STATS_URL, (query) => query.has('comuneId'));
  await openRegion(page, '', { intercept: numbers.start });
  await expect(regionHeader(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();

  await pickComune(page, UDINE.name);

  await expect(failure(page, NUMBERS_FAILURE)).toBeVisible();
  await expect(regionHeader(page).getByText(/\d+ (luoghi|categorie)/)).toHaveCount(0);
  await expect(categoryChips(page).getByRole('option')).toHaveText(['Tutti']);
});

test('a list of comuni that cannot be loaded is said to be missing, and asked again', async ({
  page,
}) => {
  const comuni = outage(page, COMUNI_URL);
  await openRegion(page, `?comune=${UDINE.name.toLowerCase()}`, { intercept: comuni.start });

  await expect(failure(page, "Impossibile caricare l'elenco dei comuni")).toBeVisible();
  comuni.end();
  await retry(page, 'i comuni').click();

  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await expect(failure(page, 'comuni')).toHaveCount(0);
});

test('a category that cannot be previewed says so and can be asked again', async ({ page }) => {
  const museums = outage(page, PLACE_LIST_URL, (query) => query.get('category') === 'MUSEUM');
  await openRegion(page, '', { intercept: museums.start });
  const section = categorySection(page, 'Museo');

  await expect(sectionFailure(section)).toContainText(
    'Impossibile caricare i luoghi di questa categoria',
  );
  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
  museums.end();
  await retry(page, 'Museo').click();

  await expect(places(section)).toHaveCount(MUSEUM_COUNT);
  await expect(sectionFailure(section)).toHaveCount(0);
});

test('a category page that cannot be loaded says so and can be asked again', async ({ page }) => {
  const list = outage(page, PLACE_LIST_URL);
  await openRegion(page, '?category=MUSEUM', { intercept: list.start });
  const section = categorySection(page, 'Museo');

  await expect(sectionFailure(section)).toContainText(
    'Impossibile caricare i luoghi di questa categoria',
  );
  await expect(nothingFound(page)).toHaveCount(0);
  list.end();
  await retry(page, 'Museo').click();

  await expect(places(section)).toHaveCount(MUSEUM_COUNT);
});

test('a failed next page keeps what is shown and waits to be asked again', async ({ page }) => {
  const nextPage = outage(
    page,
    PLACE_LIST_URL,
    (query) => query.get('offset') === String(POI_PAGE_SIZE),
  );
  await openRegion(page, '?category=RESTAURANT', { intercept: nextPage.start });
  const section = categorySection(page, 'Ristorante');
  await expect(places(section)).toHaveCount(POI_PAGE_SIZE);
  await places(section).last().scrollIntoViewIfNeeded();

  await expect(sectionFailure(section)).toContainText('Impossibile caricare altri luoghi');
  await page.waitForTimeout(SETTLE_MS);
  expect(nextPage.refused()).toBe(1);
  await expect(places(section)).toHaveCount(POI_PAGE_SIZE);
  nextPage.end();
  await retry(page, 'Ristorante').click();

  await expect(places(section)).toHaveCount(RESTAURANTS.length);
  await expect(sectionFailure(section)).toHaveCount(0);
});

test('Carica altri loads the next page', async ({ page }) => {
  await openRegion(page, '?category=RESTAURANT', { intercept: withoutAutomaticLoading(page) });
  const section = categorySection(page, 'Ristorante');
  await expect(places(section)).toHaveCount(POI_PAGE_SIZE);

  await loadMoreButton(page).click();

  await expect(placeCard(page, LAST_RESTAURANT)).toBeVisible();
  await expect(places(section)).toHaveCount(RESTAURANTS.length);
  await expect(loadMoreButton(page)).toHaveCount(0);
  await expect(section.getByText(END_OF_RESTAURANTS)).toBeVisible();
});

test('pressing Carica altri again while a page is on its way asks only once', async ({ page }) => {
  let asked = 0;
  await openRegion(page, '?category=RESTAURANT', {
    intercept: async () => {
      await withoutAutomaticLoading(page)();
      // Left unanswered, so that the page stays on its way.
      await page.route(PLACE_LIST_URL, (route) => {
        const offset = new URL(route.request().url()).searchParams.get('offset');
        if (offset !== String(POI_PAGE_SIZE)) return route.fallback();
        asked += 1;
        return undefined;
      });
    },
  });
  await loadMoreButton(page).click();
  const busy = page.getByRole('button', { name: 'Carico altri…' });
  await expect(busy).toHaveAttribute('aria-disabled', 'true');

  // Playwright holds a click back from anything marked as disabled.
  await busy.click({ force: true });
  await busy.press('Enter');
  await page.waitForTimeout(SETTLE_MS);

  expect(asked).toBe(1);
});

test('scrolling to the end of a category loads its next page', async ({ page }) => {
  await openRegion(page, '?category=RESTAURANT', { width: PHONE });
  const section = categorySection(page, 'Ristorante');
  await expect(places(section)).toHaveCount(POI_PAGE_SIZE);

  await places(section).last().scrollIntoViewIfNeeded();

  await expect(places(section)).toHaveCount(RESTAURANTS.length);
});

test('a category chip shows that category alone and says how many places it has', async ({
  page,
}) => {
  await openRegion(page);
  await expect(categoryChip(page, 'Tutti')).toHaveAttribute('aria-selected', 'true');

  await categoryChip(page, 'Museo').click();

  await expect(categoryChip(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
  await expect(categorySection(page, 'Ristorante')).toHaveCount(0);
  await expect(places(categorySection(page, 'Museo'))).toHaveCount(MUSEUM_COUNT);
  await expect(resultsAnnouncement(page)).toHaveText(`${MUSEUM_COUNT} risultati`);
  await expect(page).toHaveURL(`${REGION_PATH}?category=MUSEUM`);
});

test('the chosen category stays chosen when pressed again', async ({ page }) => {
  await openRegion(page, '?category=MUSEUM');
  await expect(places(categorySection(page, 'Museo'))).toHaveCount(MUSEUM_COUNT);

  await categoryChip(page, 'Museo').click();

  await expect(categoryChip(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
  await expect(categorySection(page, 'Ristorante')).toHaveCount(0);
  await expect(page).toHaveURL(`${REGION_PATH}?category=MUSEUM`);
});

test('Tutti brings every category back', async ({ page }) => {
  await openRegion(page, '?category=MUSEUM');

  await categoryChip(page, 'Tutti').click();

  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
  await expect(page).toHaveURL(REGION_PATH);
});

test('a category is chosen with the arrow keys and Space, and keeps the focus', async ({
  page,
}) => {
  await openRegion(page);
  await categoryChip(page, 'Tutti').focus();

  await page.keyboard.press('ArrowRight');
  await expect(categoryChip(page, 'Ristorante')).toBeFocused();
  await page.keyboard.press('Space');

  await expect(categoryChip(page, 'Ristorante')).toHaveAttribute('aria-selected', 'true');
  await expect(categorySection(page, 'Museo')).toHaveCount(0);
  await expect(page).toHaveURL(`${REGION_PATH}?category=RESTAURANT`);
  // The address changes a moment before the shell reacts to it.
  await page.waitForTimeout(SETTLE_MS);
  await expect(categoryChip(page, 'Ristorante')).toBeFocused();
});

test('Vedi tutti opens the whole category from the top of the page', async ({ page }) => {
  await openRegion(page, '', { width: PHONE });
  const seeAll = page.getByRole('button', { name: `Vedi tutti ${RESTAURANTS.length}` });
  const scrolled = scrollTopOf(regionPage(page));
  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
  await regionPage(page).evaluate((host, top) => host.scrollTo({ top }), SCROLLED_PX);
  expect(await scrolled()).toBe(SCROLLED_PX);

  await seeAll.click();

  await expect(categorySection(page, 'Museo')).toHaveCount(0);
  await expect(seeAll).toHaveCount(0);
  await expect(categoryChip(page, 'Ristorante')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(scrolled).toBe(0);
});

test('the card of another region on a region page opens that region', async ({ page }) => {
  await open(page, { path: '/italiapedia/veneto' });
  await expect(regionHeader(page, 'Veneto')).toBeVisible();

  await page.getByRole('link', { name: FRIULI }).click();

  await expect(page).toHaveURL(REGION_PATH);
  await expect(regionHeader(page)).toBeVisible();
  await expect(regionHeader(page, 'Veneto')).toHaveCount(0);
  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
  expect(await scrollTopOf(regionPage(page))()).toBe(0);
});

test('a comune is picked with the keyboard', async ({ page }) => {
  await openRegion(page);
  const filtered = requestFor(page, '/poi/stats', `comuneId=${UDINE.id}`);

  await comuneField(page).fill('udi');
  await expect(comuneOptions(page)).toHaveText([new RegExp(UDINE.name)]);
  await comuneField(page).press('ArrowDown');
  await comuneField(page).press('Enter');

  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await expect(comuneList(page)).toHaveCount(0);
  await filtered;
  await expect(page).toHaveURL(`${REGION_PATH}?comune=udine`);
  await expect(regionHeader(page).getByText(`${UDINE_PLACE_COUNT} luoghi`)).toBeVisible();
  await expect(places(categorySection(page, 'Museo'))).toHaveText(['Museo del Duomo']);
  await expect(comuneField(page)).toBeFocused();
});

test('a press on a comune let go elsewhere does not cost the keyboard its focus', async ({
  page,
}) => {
  await openRegion(page);
  await comuneField(page).click();
  await comuneOption(page, TRIESTE.name).hover();
  await page.mouse.down();
  await comuneOption(page, UDINE.name).hover();
  await page.mouse.up();

  await comuneField(page).fill('udi');
  await expect(comuneOptions(page)).toHaveText([new RegExp(UDINE.name)]);
  await comuneField(page).press('ArrowDown');
  await comuneField(page).press('Enter');

  await expect(page).toHaveURL(`${REGION_PATH}?comune=udine`);
  await expect(comuneField(page)).toBeFocused();
});

test('the comune field offers every comune by name, and picks the one pointed at', async ({
  page,
}) => {
  await openRegion(page);

  await comuneField(page).click();

  await expect(comuneOptions(page)).toHaveText([
    new RegExp(`^\\s*${LONG_COMUNE.name}\\s*${LONG_COMUNE.province}`),
    new RegExp(`^\\s*${TRIESTE.name}\\s*${TRIESTE.province}`),
    new RegExp(`^\\s*${UDINE.name}\\s*${UDINE.province}`),
  ]);
  await comuneOption(page, TRIESTE.name).click();
  await expect(comuneField(page)).toHaveValue(TRIESTE.name);
  // Left, so that a phone's keyboard does not stay over the page.
  await expect(comuneField(page)).not.toBeFocused();
});

test('text that matches no comune says so and filters nothing', async ({ page }) => {
  await openRegion(page);

  await comuneField(page).fill('zzz');
  await expect(comuneOptions(page)).toHaveText(['Nessun comune trovato']);
  await comuneField(page).press('Enter');

  await expect(page).toHaveURL(REGION_PATH);
  await expect(comuneField(page)).toHaveValue('zzz');
});

test('Escape drops what was typed and keeps the chosen comune', async ({ page }) => {
  await openRegion(page);
  await pickComune(page, UDINE.name);

  await comuneField(page).fill('tri');
  // Material ignores keys until the list it has just opened has been rendered.
  await expect(comuneOptions(page)).toHaveText([new RegExp(TRIESTE.name)]);
  await comuneField(page).press('Escape');

  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await expect(comuneField(page)).not.toBeFocused();
  await expect(comuneList(page)).toHaveCount(0);
  await expect(page).toHaveURL(`${REGION_PATH}?comune=udine`);
});

test('a comune field left empty shows the chosen comune again', async ({ page }) => {
  await openRegion(page);
  await pickComune(page, UDINE.name);

  await comuneField(page).fill('');
  await comuneField(page).press('Tab');

  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await expect(page).toHaveURL(`${REGION_PATH}?comune=udine`);
});

test('the clear button removes the comune filter', async ({ page }) => {
  await openRegion(page);
  await expect(clearComune(page)).toHaveCount(0);
  await pickComune(page, UDINE.name);

  await clearComune(page).click();

  await expect(comuneField(page)).toHaveValue('');
  await expect(clearComune(page)).toHaveCount(0);
  await expect(comuneList(page)).toHaveCount(0);
  await expect(page).toHaveURL(REGION_PATH);
  await expect(regionHeader(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();
});

test('picking the chosen comune again keeps its places', async ({ page }) => {
  await openRegion(page, '?category=MUSEUM');
  await pickComune(page, UDINE.name);
  const section = categorySection(page, 'Museo');
  await expect(places(section)).toHaveText(['Museo del Duomo']);

  await pickComune(page, UDINE.name);
  await page.waitForTimeout(SETTLE_MS);

  await expect(places(section)).toHaveText(['Museo del Duomo']);
});

test('a very long comune name does not widen the page at 360px', async ({ page }) => {
  await openRegion(page, '', { width: NARROWEST });

  await comuneField(page).click();
  const option = comuneOption(page, LONG_COMUNE.name);
  const panel = await box(option);
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(NARROWEST);
  await option.click();

  await expect(comuneField(page)).toHaveValue(LONG_COMUNE.name);
  await expect(places(categorySection(page, 'Cantina'))).toHaveCount(1);
  expect(await sidewaysOverflow(regionPage(page))).toBe(0);
  expect(await sidewaysOverflow(root(page))).toBe(0);
  const clear = await box(clearComune(page));
  expect(clear.x + clear.width).toBeLessThanOrEqual(NARROWEST);
});

test('a very long comune name from the location stays inside a 360px page', async ({ page }) => {
  const { name, province, regionId, latitude, longitude } = LONG_COMUNE;
  await shareLocation(page, { latitude, longitude });
  await openRegion(page, '', {
    width: NARROWEST,
    intercept: answerWith(page, NEAREST_URL, { name, province, regionId, distance_km: 0 }),
  });

  await expect(locationChip(page)).toContainText(name);
  expect(await sidewaysOverflow(regionPage(page))).toBe(0);
  const remove = await box(removeLocationFilter(page));
  expect(remove.x + remove.width).toBeLessThanOrEqual(NARROWEST);

  await pickComune(page, UDINE.name);

  await expect(locationBanner(page)).toContainText(name);
  expect(await sidewaysOverflow(regionPage(page))).toBe(0);
  const ignore = await box(ignoreSuggestion(page));
  expect(ignore.x + ignore.width).toBeLessThanOrEqual(NARROWEST);
});

test('the address chooses the category and the comune', async ({ page }) => {
  await openRegion(page, '?category=MUSEUM&comune=udine');

  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await expect(categoryChip(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
  await expect(places(categorySection(page, 'Museo'))).toHaveText(['Museo del Duomo']);
  await expect(page).toHaveURL(`${REGION_PATH}?category=MUSEUM&comune=udine`);
});

test('a category the app does not know is ignored', async ({ page }) => {
  await openRegion(page, '?category=toString');

  await expect(categoryChip(page, 'Tutti')).toHaveAttribute('aria-selected', 'true');
  await expect(places(categorySection(page, 'Ristorante'))).toHaveCount(PREVIEW_SIZE);
  await expect(page).toHaveURL(REGION_PATH);
});

for (const [button, remaining] of [
  ['Rimuovi filtro categoria', '?comune=trieste'],
  ['Rimuovi filtro comune', '?category=WINERY'],
]) {
  test(`a category with no places in a comune offers to ${button.toLowerCase()}`, async ({
    page,
  }) => {
    await openRegion(page, '?category=WINERY&comune=trieste');
    await expect(nothingFound(page)).toHaveText(
      `Nessun punto di interesse a ${TRIESTE.name} nella categoria selezionata`,
    );

    await page.getByRole('button', { name: button, exact: true }).click();

    await expect(nothingFound(page)).toHaveCount(0);
    await expect(places(regionPage(page)).first()).toBeVisible();
    await expect(page).toHaveURL(`${REGION_PATH}${remaining}`);
  });
}

test('a region with no places at all says so', async ({ page }) => {
  await openRegion(page, '', { intercept: answerWith(page, STATS_URL, []) });

  await expect(nothingFound(page)).toHaveText('Nessun punto di interesse trovato');
  await expect(page.getByRole('button', { name: /Rimuovi filtro/ })).toHaveCount(0);
});

test('a shared location filters its comune, and removing it is remembered', async ({ page }) => {
  await shareLocation(page);
  await openRegion(page);
  await expect(locationChip(page)).toContainText(`La tua zona: ${TRIESTE.name}`);
  await expect(comuneField(page)).toHaveValue(TRIESTE.name);
  await expect(locationBanner(page)).toHaveCount(0);

  await removeLocationFilter(page).click();

  await expect(locationChip(page)).toHaveCount(0);
  await expect(comuneField(page)).toHaveValue('');
  await expect(locationBanner(page)).toHaveCount(0);
  await page.reload();
  await expect(regionHeader(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();
  await page.waitForTimeout(SETTLE_MS);
  await expect(comuneField(page)).toHaveValue('');
  await expect(locationBanner(page)).toHaveCount(0);
});

test('a comune picked by hand is not marked as the location of the user', async ({ page }) => {
  await shareLocation(page);
  await openRegion(page);
  await expect(locationChip(page)).toBeVisible();

  await pickComune(page, UDINE.name);

  await expect(locationChip(page)).toHaveCount(0);
  await expect(locationBanner(page)).toContainText(TRIESTE.name);
});

test('a location away from the chosen comune is offered as a filter', async ({ page }) => {
  await shareLocation(page);
  await openRegion(page, '?comune=udine');
  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await expect(locationBanner(page)).toContainText(`Sei vicino a ${TRIESTE.name}`);

  await page.getByRole('button', { name: 'Filtra', exact: true }).click();

  await expect(comuneField(page)).toHaveValue(TRIESTE.name);
  await expect(locationChip(page)).toBeVisible();
  await expect(locationBanner(page)).toHaveCount(0);
});

test('an ignored location suggestion does not come back', async ({ page }) => {
  await shareLocation(page);
  await openRegion(page, '?comune=udine');

  await ignoreSuggestion(page).click();

  await expect(locationBanner(page)).toHaveCount(0);
  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await page.reload();
  await expect(comuneField(page)).toHaveValue(UDINE.name);
  await page.waitForTimeout(SETTLE_MS);
  await expect(locationBanner(page)).toHaveCount(0);
});

test('a location far from the comune it is matched to is not used', async ({ page }) => {
  await shareLocation(page, ROME);
  const { requests } = await openRegion(page);
  await expect.poll(() => requests.map((request) => request.path)).toContain('comuni/nearest');
  await page.waitForTimeout(SETTLE_MS);

  await expect(comuneField(page)).toHaveValue('');
  await expect(locationBanner(page)).toHaveCount(0);
});

/** Answers as if Veneto had content and one comune, so that it can be visited. */
async function openUpVeneto(page: Page): Promise<void> {
  const venice = { ...UDINE, id: 'comune-venezia', name: 'Venezia', province: 'VE' };
  const regions = REGIONS.map((region) =>
    region.id === 'veneto' ? { ...region, hasKB: true } : region,
  );
  await answerWith(page, REGIONS_URL, regions)();
  await answerWith(page, /\/api\/v1\/comuni\?.*regionId=veneto/, {
    data: [{ ...venice, regionId: 'veneto' }],
    total: 1,
  })();
}

test('a comune of another region is offered as a way there', async ({ page }) => {
  await shareLocation(page);
  await open(page, { path: REGION_PATH, intercept: () => openUpVeneto(page) });
  // Visiting the first region is what loads the comuni that the second one points to.
  await expect(locationChip(page)).toBeVisible();
  await landingCrumb(page).click();
  await northRow(page).getByRole('link', { name: 'Veneto' }).click();
  await expect(regionHeader(page, 'Veneto')).toBeVisible();
  await comuneField(page).click();

  await comuneList(page)
    .getByRole('option', { name: /Ti trovi a Trieste \(TS\)/ })
    .click();

  await expect(page).toHaveURL(`${REGION_PATH}?comune=trieste`);
  await expect(regionHeader(page)).toBeVisible();
  await expect(comuneField(page)).toHaveValue(TRIESTE.name);
});

test('the chat button opens the chat about the region', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('italia-region', 'toscana'));
  await openRegion(page);

  await page.getByRole('button', { name: 'Chatta su questa regione' }).click();

  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => localStorage.getItem('italia-region'))).toBe(
    'friuli-venezia-giulia',
  );
});

test('an unknown region leads back to the landing page', async ({ page }) => {
  await open(page, { path: '/italiapedia/atlantide' });

  await expect(page).toHaveURL(LANDING_PATH);
});

test('leaving a region drops its comune filter', async ({ page }) => {
  await openRegion(page);
  await pickComune(page, UDINE.name);

  await landingCrumb(page).click();
  await friuliCard(page).click();

  await expect(comuneField(page)).toHaveValue('');
  await expect(regionHeader(page).getByText(`${POI_CATALOGUE.length} luoghi`)).toBeVisible();
});

const openPlace = (page: Page, setup: Omit<PageSetup, 'path'> = {}) =>
  open(page, { ...setup, path: PLACE_PATH });

async function bottomOf(target: Locator): Promise<number> {
  const { y, height } = await box(target);
  return y + height;
}

/** Presses the bookmark and waits for the server to have answered. */
async function bookmark(page: Page): Promise<void> {
  const answered = page.waitForResponse(SAVE_URL);
  await saveButton(page).click();
  await (await answered).finished();
}

const changesToSaved = (requests: RecordedRequest[]) =>
  requests
    .filter(({ method, path }) => method !== 'GET' && path.startsWith('saved-items'))
    .map(({ method }) => method);

test('a place is shown with its category, address, photo and description', async ({ page }) => {
  await openPlace(page);

  await expect(mainHeadings(page)).toHaveText([PLACE.name]);
  // The last step of the breadcrumb and the badge over the name.
  await expect(placePage(page).getByText('Ristorante', { exact: true })).toHaveCount(2);
  await expect(placePhoto(page, PLACE.name)).toHaveAttribute('src', PLACE.imageUrl!);
  await expect(placeSkeletons(page)).toHaveCount(0);
  await expect(placeSection(page, 'Descrizione')).toContainText(PLACE.description!);
  await expect(placeSection(page, 'Dettagli').getByRole('term')).toHaveText('Indirizzo');
  await expect(placeSection(page, 'Dettagli').getByRole('definition')).toHaveText(PLACE.address!);
  await expect(placeFailures(page)).toHaveCount(0);
});

test('a place with nothing but a name offers only to save it', async ({ page }) => {
  await openPlace(page, { intercept: answerWith(page, PLACE_URL, BARE_PLACE) });
  await expect(placeHeading(page, PLACE.name)).toBeVisible();

  await expect(saveButton(page)).toBeVisible();
  await expect(placeActions(page).getByRole('link')).toHaveCount(0);
  await expect(placePhoto(page, PLACE.name)).toHaveCount(0);
  await expect(placeSection(page, 'Descrizione')).toHaveCount(0);
  await expect(placeSection(page, 'Dettagli')).toHaveCount(0);
});

test('a place without a website offers its map alone', async ({ page }) => {
  await open(page, { path: `${REGION_PATH}/${PLACE_WITHOUT_WEBSITE.id}` });

  await expect(mapsLink(page)).toHaveAttribute('href', PLACE_WITHOUT_WEBSITE.mapsUrl!);
  await expect(websiteLink(page)).toHaveCount(0);
});

for (const [name, link, address] of [
  ['the map', mapsLink, PLACE.mapsUrl!],
  ['the website', websiteLink, PLACE.websiteUrl!],
] as const) {
  test(`${name} of a place opens in a new window`, async ({ page }) => {
    await page.context().route(EXTERNAL_SITES, (route) => route.fulfill({ body: 'external' }));
    await openPlace(page);
    await expect(link(page)).toHaveAttribute('rel', 'noopener noreferrer');

    const opened = page.waitForEvent('popup');
    await link(page).click();

    await expect(await opened).toHaveURL(address);
    await expect(page).toHaveURL(PLACE_PATH);
  });
}

test('the breadcrumb of a place leads back to its region', async ({ page }) => {
  await openPlace(page);

  await breadcrumb(page).getByRole('link', { name: FRIULI }).click();

  await expect(page).toHaveURL(REGION_PATH);
});

test('a place on its way has a heading and says that it is loading', async ({ page }) => {
  // Left unanswered, so that the place never arrives.
  await openPlace(page, { intercept: () => page.route(PLACE_URL, () => {}) });

  await expect(mainHeadings(page)).toHaveText(['Punto di interesse']);
  await expect(placeLoadingStatus(page)).toBeAttached();
  await expect(placeSkeletons(page).first()).toBeVisible();
});

test('a place that cannot be loaded says so and can be asked again', async ({ page }) => {
  const place = outage(page, PLACE_URL);
  await openPlace(page, { intercept: place.start });
  await expect(placeFailures(page)).toHaveText([PLACE_FAILURE]);
  await expect(mainHeadings(page)).toHaveText(['Punto di interesse']);
  await expect(placeSkeletons(page)).toHaveCount(0);

  place.end();
  await retry(page, 'il punto di interesse').click();

  await expect(mainHeadings(page)).toHaveText([PLACE.name]);
  await expect(placeFailures(page)).toHaveCount(0);
});

// Angular decodes the address, so `%2F` reaches the page as a slash.
test('an address that points past the places asks for nothing and says so', async ({ page }) => {
  const { requests } = await open(page, { path: `${REGION_PATH}/..%2Fsaved-items` });

  await expect(placeFailures(page)).toHaveText([PLACE_FAILURE]);
  const asked = requests.map((request) => request.path);
  expect(asked.filter((path) => path.startsWith('poi/') || path.endsWith('/related'))).toEqual([]);
});

test('similar places that cannot be loaded say so and can be asked again', async ({ page }) => {
  const similar = outage(page, SIMILAR_URL);
  await openPlace(page, { intercept: similar.start });
  await expect(placeHeading(page, PLACE.name)).toBeVisible();
  await expect(placeFailures(page)).toHaveText([SIMILAR_FAILURE]);

  similar.end();
  await retry(page, 'i luoghi simili').click();

  await expect(places(similarPlaces(page))).toHaveCount(SIMILAR_COUNT);
  await expect(placeFailures(page)).toHaveCount(0);
});

for (const [found, shown] of [
  [1, 0],
  [2, 1],
]) {
  test(`with ${found} similar, the section is shown ${shown} times`, async ({ page }) => {
    const answered = page.waitForResponse(SIMILAR_URL);
    const similar = POIS.slice(1, 1 + found);
    await openPlace(page, { intercept: answerWith(page, SIMILAR_URL, similar) });
    await (await answered).finished();

    await expect(placeHeading(page, PLACE.name)).toBeVisible();
    await expect(similarHeading(page)).toHaveCount(shown);
  });
}

test('a similar place opens its own page, with its own similar places', async ({ page }) => {
  await openPlace(page);

  await placeCard(page, OTHER_PLACE.name).click();

  await expect(page).toHaveURL(`${REGION_PATH}/${OTHER_PLACE.id}`);
  await expect(mainHeadings(page)).toHaveText([OTHER_PLACE.name]);
  await expect(placeSection(page, 'Descrizione')).toContainText(OTHER_PLACE.description!);
  await expect(placeCard(page, PLACE.name)).toBeVisible();
});

test('the similar places scroll when dragged by one of them, and it does not open', async ({
  page,
}) => {
  await openPlace(page, { width: PHONE });
  const card = placeCard(page, PLACE_WITHOUT_WEBSITE.name);
  await card.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await box(card);

  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y + height / 2, { steps: DRAG_STEPS });
  await page.mouse.up();

  // Most of the drag: a link that the browser drags itself stops the row after the first pixels.
  await expect.poll(scrolledSideways(similarPlaces(page))).toBeGreaterThan(width / 4);
  await expect(page).toHaveURL(PLACE_PATH);
});

test('the bookmark saves the place, and pressing it again removes it', async ({ page }) => {
  const { requests } = await openPlace(page);
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');

  await bookmark(page);
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(saveButton(page)).toHaveText('Salvato');
  await saveButton(page).click();

  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(saveButton(page)).toHaveText('Salva');
  await expect.poll(() => changesToSaved(requests)).toEqual(['POST', 'DELETE']);
});

test('a place that cannot be saved stays unsaved and says so', async ({ page }) => {
  const saving = outage(page, SAVE_URL);
  await openPlace(page, { intercept: saving.start });

  await saveButton(page).click();

  await expect(notice(page)).toHaveText(`Impossibile salvare "${PLACE.name}"`);
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test('a place that cannot be removed stays saved and says so', async ({ page }) => {
  const removing = outage(page, SAVED_ITEM_URL);
  await openPlace(page, { intercept: removing.start });
  await bookmark(page);

  await saveButton(page).click();

  await expect(notice(page)).toHaveText(`Impossibile rimuovere "${PLACE.name}" dai salvati`);
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
});

test('pressing the bookmark while a removal is on its way asks for nothing more', async ({
  page,
}) => {
  // Left unanswered, so that the removal stays on its way.
  const intercept = () => page.route(SAVED_ITEM_URL, () => {});
  const { requests } = await openPlace(page, { intercept });
  await bookmark(page);
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');

  await saveButton(page).click();
  await page.waitForTimeout(SETTLE_MS);

  expect(changesToSaved(requests)).toEqual(['POST']);
});

test('Chiedi alla chat fills the composer without sending', async ({ page }) => {
  const { requests } = await openPlace(page);

  await placeSection(page, 'Chiedi alla chat')
    .getByRole('button', { name: 'Apri in chat' })
    .click();

  await expect(page).toHaveURL('/');
  await expect(composer(page)).toHaveValue(`Parlami di ${PLACE.name} a ${FRIULI}`);
  await page.waitForTimeout(SETTLE_MS);
  expect(requests.map((request) => request.path)).not.toContain('chat/stream');
});

test('the action bar shows only on phones', async ({ page }) => {
  await openPlace(page, { width: PHONE });
  await expect(actionBar(page).getByRole('link', { name: 'Apri in Maps' })).toBeVisible();
  await expect(actionBar(page).getByRole('link', { name: 'Sito web' })).toBeVisible();
  await expect(actionBar(page).getByRole('button', { name: 'Salva' })).toBeVisible();
  await expect(placeActions(page)).toHaveCount(1);

  for (const width of [MEDIUM, DESKTOP]) {
    await page.setViewportSize({ width, height: HEIGHT });
    await expect(actionBar(page)).toHaveCount(0);
    await expect(placeActions(page)).toHaveCount(1);
    await expect(mapsLink(page)).toBeVisible();
  }
});

test('saving on the narrowest phone does not move the actions', async ({ page }) => {
  await openPlace(page, { width: NARROWEST });
  const before = await box(actionBar(page));

  await bookmark(page);
  await expect(saveButton(page)).toHaveText('Salvato');

  expect(await box(actionBar(page))).toEqual(before);
  const tops = await placeActions(page)
    .locator(':scope > *')
    .evaluateAll((actions) => actions.map((action) => action.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
});

test('the action bar rests on the navigation, and hides nothing at the end of the page', async ({
  page,
}) => {
  await openPlace(page, { width: PHONE });
  const gapUnderBar = async () => (await box(navBar(page))).y - (await bottomOf(actionBar(page)));
  await expect.poll(gapUnderBar).toBeCloseTo(0, 0);

  await placePage(page).evaluate((host) => host.scrollTo({ top: host.scrollHeight }));

  await expect.poll(gapUnderBar).toBeCloseTo(0, 0);
  expect(await bottomOf(similarPlaces(page))).toBeLessThanOrEqual((await box(actionBar(page))).y);
});

test('a failure notice on a phone stays clear of the action bar', async ({ page }) => {
  // The notice scales in, so its box only holds still without motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const saving = outage(page, SAVE_URL);
  await openPlace(page, { width: PHONE, intercept: saving.start });

  await saveButton(page).click();
  await expect(notice(page)).toBeVisible();

  await expect
    .poll(async () => (await box(actionBar(page))).y - (await bottomOf(notice(page))))
    .toBeGreaterThanOrEqual(0);
});

test('a very long place name does not widen the page at 360px', async ({ page }) => {
  const longPlace = { ...LONG_PLACE, websiteUrl: PLACE.websiteUrl };
  await open(page, {
    path: `${REGION_PATH}/${longPlace.id}`,
    width: NARROWEST,
    intercept: answerWith(page, new RegExp(`/api/v1/poi/${longPlace.id}$`), longPlace),
  });
  await expect(placeHeading(page, longPlace.name)).toBeVisible();

  expect(await sidewaysOverflow(placePage(page))).toBe(0);
  expect(await sidewaysOverflow(root(page))).toBe(0);
  const save = await box(saveButton(page));
  expect(save.x + save.width).toBeLessThanOrEqual(NARROWEST);
});

test('a photo on its way has a placeholder', async ({ page }) => {
  await openPlace(page, { intercept: () => page.route(PLACE_PHOTO, () => {}) });

  await expect(placeHeading(page, PLACE.name)).toBeVisible();
  await expect(placeSkeletons(page)).toBeVisible();
});

test('a photo that cannot be loaded is left out', async ({ page }) => {
  await openPlace(page, { intercept: () => page.route(PLACE_PHOTO, (route) => route.abort()) });

  await expect(placeSection(page, 'Descrizione')).toBeVisible();
  await expect(placePhoto(page, PLACE.name)).toHaveCount(0);
  await expect(placeSkeletons(page)).toHaveCount(0);
});
