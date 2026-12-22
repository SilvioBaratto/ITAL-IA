import { expect, test, type Locator, type Page } from '@playwright/test';
import type { PointOfInterest } from '../src/app/models/poi.model';
import { mockBackend, type RecordedRequest } from './support/mock-backend';
import { POI_CATALOGUE, POIS, REGIONS } from './support/mock-data';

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

// The second place already has a comune of over 40 characters; its name is made as long.
const LONG_PLACE: PointOfInterest = {
  ...POIS[1],
  name: 'Antichissima Osteria della Vecchia Filanda e del Mulino di Sopra',
};
const LONG_PLACE_COMUNE = `${LONG_PLACE.comune!.name} (${LONG_PLACE.comune!.province})`;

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
