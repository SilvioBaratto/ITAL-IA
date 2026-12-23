import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import type { SavedItem } from '../src/app/models/saved-item.model';
import {
  addressText,
  BOTTOM_SHEET_SELECTOR,
  bottomSheet,
  categoryFilters,
  chooseRegion,
  descriptionText,
  detailsButton,
  dialogContainer,
  documentRoot,
  headingNamed,
  HOME_REGION,
  homeRegionName,
  inertContent,
  linkNamed,
  listItems,
  mainContent,
  mainLandmark,
  mapLink,
  notice,
  noticeMessage,
  openDialog,
  optionNamed,
  OTHER_REGION,
  OTHER_REGION_ID,
  otherRegionName,
  OVERLAY_DISMISSALS,
  pageError,
  pageHeading,
  removeSavedButton,
  restaurantLabel,
  SAFE_LINK_REL,
  SAVED_PATH,
  savedHeading,
  SCROLL_BLOCKED_CLASS,
  sectionHeading,
  skeletons,
  statuses,
  tryAgainButton,
  undoOrCancelButton,
} from './support/app-elements';
import { declaredLanguage } from './support/measures';
import { savedItemRequests } from './support/mock-backend';
import { SAVED_ITEMS } from './support/mock-data';
import { openShell, redraw, type Visit } from './support/open-app';
import {
  fakeExternalSites,
  heldAnswer,
  SAVED_ITEM_URL,
  SAVED_LIST_URL,
  savedListReply,
  serverRefusal,
} from './support/spec-replies';
import {
  DESKTOP_WIDTH,
  EXPANDED_WIDTH,
  NAVIGATION_WIDTHS,
  PHONE_WIDTH,
  VIEWPORT_HEIGHT,
  WIDTHS_ARE_SET_HERE,
} from './support/viewports';

const OUTLASTS_A_TIMED_NOTICE_MS = 6000;
const PAST_THE_SWIPE_THRESHOLD_PX = 120;
const SWIPE_X_PX = 100;
const CROSSINGS = [
  { change: 'widens', from: PHONE_WIDTH, to: EXPANDED_WIDTH },
  { change: 'narrows', from: EXPANDED_WIDTH, to: PHONE_WIDTH },
];

const [OSTERIA, MUSEUM] = SAVED_ITEMS;
const TUSCAN_PLACE: SavedItem = {
  ...MUSEUM,
  id: 'saved-3',
  name: 'Piazza del Campo',
  category: 'PLACE',
  region: OTHER_REGION_ID,
  address: 'Il Campo, Siena',
};

test.skip(({ isMobile }) => isMobile, WIDTHS_ARE_SET_HERE);

const savedList = (page: Page) => mainContent(page).getByRole('list', { name: 'Elementi salvati' });
const card = (page: Page, { name }: SavedItem) =>
  listItems(savedList(page)).filter({ hasText: name });
const detailHeading = (page: Page, { name }: SavedItem) => sectionHeading(openDialog(page), name);
const websiteLink = (page: Page, { name }: SavedItem) =>
  linkNamed(openDialog(page), `Sito web di ${name}`);
const closeButton = (page: Page) =>
  openDialog(page).getByRole('button', { name: 'Chiudi dettaglio' });
const categoryFilter = (page: Page, name: string) => optionNamed(categoryFilters(page), name);
const regionFilters = (page: Page) => page.getByRole('listbox', { name: 'Filtra per regione' });
const regionFilter = (page: Page, name: string) => optionNamed(regionFilters(page), name);
const announcement = (page: Page) => statuses(mainContent(page)).first();
// The array form also waits for a replaced notice to have left.
async function expectNotice(page: Page, message: string): Promise<void> {
  await expect(noticeMessage(page)).toHaveText([message]);
}
const retryButton = (page: Page) => tryAgainButton(mainContent(page));
const loadMoreButton = (page: Page) =>
  mainContent(page).getByRole('button', { name: 'Carica altri elementi salvati' });
const nothingMatches = (page: Page) =>
  mainContent(page).getByText('Nessun elemento con questi filtri');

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

const openSaved = (
  page: Page,
  { width = DESKTOP_WIDTH, intercept }: Pick<Visit, 'width' | 'intercept'> = {},
) => openShell(page, { path: SAVED_PATH, width, intercept });

async function openDetail(page: Page, item: SavedItem): Promise<void> {
  await detailsButton(page, item.name).click();
  // The heading takes focus once the surface is ready for keys and clicks.
  await expect(detailHeading(page, item)).toBeFocused();
}

/** Returns how far down the sheet's surface still is at the moment the finger has lifted. */
async function swipeDown(target: Locator): Promise<string> {
  return target.evaluate(
    (element, { sheet, x, distance }) => {
      const surface = element.closest<HTMLElement>(sheet)!;
      const touchAt = (clientY: number) =>
        new Touch({ identifier: 0, target: element, clientX: x, clientY });
      const fire = (type: string, touches: Touch[]) =>
        element.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches }));

      fire('touchstart', [touchAt(0)]);
      fire('touchmove', [touchAt(distance)]);
      fire('touchend', []);
      return surface.style.translate;
    },
    { sheet: BOTTOM_SHEET_SELECTOR, x: SWIPE_X_PX, distance: PAST_THE_SWIPE_THRESHOLD_PX },
  );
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
  for (const width of NAVIGATION_WIDTHS) {
    test(`one heading names the page at ${width}px`, async ({ page }) => {
      await openSaved(page, { width });

      await expect(savedHeading(page)).toHaveCount(1);
      await expect(pageHeading(page)).toHaveCount(1);
      await expect(mainLandmark(page)).toHaveCount(1);
    });
  }

  test('a card shows the place and links to its map', async ({ page }) => {
    await openSaved(page);
    const osteria = card(page, OSTERIA);

    await expect(restaurantLabel(osteria)).toBeVisible();
    await expect(homeRegionName(osteria)).toBeVisible();
    await expect(descriptionText(osteria, OSTERIA)).toBeVisible();
    await expect(addressText(osteria, OSTERIA)).toBeVisible();
    await expect(mapLink(osteria, OSTERIA.name)).toHaveAttribute('href', OSTERIA.mapsUrl!);
    await expect(mapLink(osteria, OSTERIA.name)).toHaveAttribute('target', '_blank');
    await expect(mapLink(osteria, OSTERIA.name)).toHaveAttribute('rel', SAFE_LINK_REL);
    await expect(mapLink(osteria, OSTERIA.name)).toHaveText('Maps');
  });

  test('the map link of a card opens a new tab and no detail', async ({ page }) => {
    await openSaved(page);
    await fakeExternalSites(page);

    const address = await followInNewTab(page, mapLink(card(page, OSTERIA), OSTERIA.name));

    expect(address).toBe(OSTERIA.mapsUrl);
    await redraw(page);
    await expect(openDialog(page)).toHaveCount(0);
  });

  test('the links of the detail open new tabs and leave it open', async ({ page }) => {
    await openSaved(page);
    await fakeExternalSites(page);
    await openDetail(page, OSTERIA);

    const mapAddress = await followInNewTab(page, mapLink(openDialog(page), OSTERIA.name));
    expect(mapAddress).toBe(OSTERIA.mapsUrl);
    expect(await followInNewTab(page, websiteLink(page, OSTERIA))).toBe(OSTERIA.website);

    await redraw(page);
    await expect(openDialog(page)).toBeVisible();
  });

  test('a card opens a dialog on desktop and a sheet on phones', async ({ page }) => {
    await openSaved(page);

    await openDetail(page, OSTERIA);
    await expect(dialogContainer(page)).toBeVisible();
    await expect(bottomSheet(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialogContainer(page)).toHaveCount(0);

    await page.setViewportSize({ width: PHONE_WIDTH, height: VIEWPORT_HEIGHT });
    await openDetail(page, OSTERIA);
    await expect(bottomSheet(page)).toBeVisible();
    await expect(dialogContainer(page)).toHaveCount(0);
  });

  for (const width of [PHONE_WIDTH, DESKTOP_WIDTH]) {
    test(`the detail shows everything about the place at ${width}px`, async ({ page }) => {
      await openSaved(page, { width });
      const detail = openDialog(page);

      await openDetail(page, OSTERIA);

      await expect(detail).toHaveAccessibleName(OSTERIA.name);
      await expect(restaurantLabel(detail)).toBeVisible();
      await expect(homeRegionName(detail)).toBeVisible();
      await expect(descriptionText(detail, OSTERIA)).toBeVisible();
      await expect(addressText(detail, OSTERIA)).toBeVisible();
      const photo = detail.getByRole('img', { name: OSTERIA.name });
      await expect(photo).toHaveAttribute('src', OSTERIA.imageUrl!);
      await expect(mapLink(detail, OSTERIA.name)).toHaveAttribute('href', OSTERIA.mapsUrl!);
      await expect(mapLink(detail, OSTERIA.name)).toHaveText('Maps');
      await expect(websiteLink(page, OSTERIA)).toHaveAttribute('href', OSTERIA.website!);
      await expect(websiteLink(page, OSTERIA)).toHaveAttribute('target', '_blank');
      expect(await declaredLanguage(descriptionText(detail, OSTERIA))).toBe('it');
    });
  }

  test('the detail leaves out what the place does not have', async ({ page }) => {
    await openSaved(page);

    await openDetail(page, MUSEUM);

    await expect(descriptionText(openDialog(page), MUSEUM)).toBeVisible();
    await expect(openDialog(page).getByRole('img')).toHaveCount(0);
    await expect(websiteLink(page, MUSEUM)).toHaveCount(0);
  });

  const dismissals = [
    ...OVERLAY_DISMISSALS,
    { gesture: 'the close button', dismiss: (page: Page) => closeButton(page).click() },
  ];

  for (const width of [PHONE_WIDTH, DESKTOP_WIDTH]) {
    for (const { gesture, dismiss } of dismissals) {
      test(`${gesture} closes the detail at ${width}px and keeps the place`, async ({ page }) => {
        const { requests } = await openSaved(page, { width });
        await openDetail(page, OSTERIA);

        await dismiss(page);

        await expect(openDialog(page)).toHaveCount(0);
        await expect(detailsButton(page, OSTERIA.name)).toBeFocused();
        expect(savedItemRequests(requests, 'DELETE')).toHaveLength(0);
      });
    }
  }

  test('a second press before the detail takes focus opens no second one', async ({ page }) => {
    await openSaved(page);

    await detailsButton(page, OSTERIA.name).evaluate((button: HTMLElement) => {
      button.click();
      button.click();
    });

    await expect(detailHeading(page, OSTERIA)).toBeFocused();
    await expect(dialogContainer(page)).toHaveCount(1);
  });

  test('the detail can be opened again once it is closed', async ({ page }) => {
    await openSaved(page);
    await openDetail(page, OSTERIA);
    await page.keyboard.press('Escape');
    await expect(openDialog(page)).toHaveCount(0);

    await openDetail(page, MUSEUM);

    await expect(descriptionText(openDialog(page), MUSEUM)).toBeVisible();
  });

  for (const { change, from, to } of CROSSINGS) {
    test(`the detail stays usable when the window ${change}`, async ({ page }) => {
      await openSaved(page, { width: from });
      await openDetail(page, OSTERIA);

      await page.setViewportSize({ width: to, height: VIEWPORT_HEIGHT });
      await page.keyboard.press('Escape');

      await expect(openDialog(page)).toHaveCount(0);
      await expect(inertContent(page)).toHaveCount(0);
      await expect(documentRoot(page)).not.toHaveClass(SCROLL_BLOCKED_CLASS);
      await categoryFilter(page, 'Museo').click();
      await expect(card(page, MUSEUM)).toBeVisible();
      await expect(card(page, OSTERIA)).toHaveCount(0);
    });
  }

  test('Rimuovi on a card does not open the detail', async ({ page }) => {
    const { requests } = await openSaved(page);

    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();

    await expect(notice(page)).toContainText(`"${OSTERIA.name}" rimosso dai salvati`);
    await expect(card(page, OSTERIA)).toHaveCount(0);
    await expect(openDialog(page)).toHaveCount(0);
    expect(savedItemRequests(requests, 'DELETE').map(({ path }) => path)).toEqual([
      `saved-items/${OSTERIA.id}`,
    ]);
  });

  for (const width of [PHONE_WIDTH, DESKTOP_WIDTH]) {
    test(`Rimuovi in the detail closes it and removes the place at ${width}px`, async ({
      page,
    }) => {
      const { requests } = await openSaved(page, { width });
      await openDetail(page, OSTERIA);

      await removeSavedButton(openDialog(page), OSTERIA.name).click();

      await expect(openDialog(page)).toHaveCount(0);
      await expect(card(page, OSTERIA)).toHaveCount(0);
      await expect(notice(page)).toContainText(`"${OSTERIA.name}" rimosso dai salvati`);
      expect(savedItemRequests(requests, 'DELETE').map(({ path }) => path)).toEqual([
        `saved-items/${OSTERIA.id}`,
      ]);
    });
  }

  test('the removal notice stays and Annulla restores', async ({ page }) => {
    const { requests } = await openSaved(page);
    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();
    await expect(card(page, OSTERIA)).toHaveCount(0);

    await page.waitForTimeout(OUTLASTS_A_TIMED_NOTICE_MS);
    await expect(notice(page)).toBeVisible();
    await undoOrCancelButton(page).click();

    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    expect(savedItemRequests(requests, 'POST')).toHaveLength(1);
  });

  test('"Annulla" leaves alone the list of a region chosen since', async ({ page }) => {
    const { requests } = await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route) => {
          const region = new URL(route.request().url()).searchParams.get('region');
          const places = region === OTHER_REGION_ID ? [TUSCAN_PLACE] : [OSTERIA];
          return route.fulfill(savedListReply(places));
        }),
    });
    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();
    await chooseRegion(page, OTHER_REGION);
    await expect(card(page, TUSCAN_PLACE)).toBeVisible();
    const restored = page.waitForResponse((response) => response.request().method() === 'POST');

    await undoOrCancelButton(page).click();
    await restored;
    await redraw(page);

    await expect(card(page, OSTERIA)).toHaveCount(0);
    expect(savedItemRequests(requests, 'POST')).toHaveLength(1);
  });

  test('closing the removal notice keeps the place removed', async ({ page }) => {
    const { requests } = await openSaved(page);
    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();

    await page.getByRole('button', { name: 'Chiudi notifica' }).click();

    await expect(notice(page)).toHaveCount(0);
    await expect(card(page, OSTERIA)).toHaveCount(0);
    expect(savedItemRequests(requests, 'POST')).toHaveLength(0);
  });

  test('a removal the server refuses brings the place back', async ({ page }) => {
    const answer = heldAnswer();
    await openSaved(page, {
      intercept: () =>
        page.route(SAVED_ITEM_URL, async (route) => {
          await answer.released;
          await route.fulfill(serverRefusal());
        }),
    });

    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();
    await expect(card(page, OSTERIA)).toHaveCount(0);
    answer.release();

    await expect(card(page, OSTERIA)).toBeVisible();
    await expectNotice(page, `Impossibile rimuovere "${OSTERIA.name}" dai salvati`);
    await expect(undoOrCancelButton(page)).toHaveCount(0);
  });

  test('a late refusal keeps the "Annulla" of a newer removal', async ({ page }) => {
    const answer = heldAnswer();
    await openSaved(page, {
      intercept: () =>
        page.route(SAVED_ITEM_URL, async (route) => {
          if (!route.request().url().endsWith(OSTERIA.id)) return route.fallback();
          await answer.released;
          await route.fulfill(serverRefusal());
        }),
    });
    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();
    await removeSavedButton(card(page, MUSEUM), MUSEUM.name).click();
    await expectNotice(page, `"${MUSEUM.name}" rimosso dai salvati`);

    answer.release();

    await expectNotice(
      page,
      `Impossibile rimuovere "${OSTERIA.name}" dai salvati. "${MUSEUM.name}" rimosso dai salvati.`,
    );
    await undoOrCancelButton(page).click();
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
          await route.fulfill(serverRefusal());
        }),
    });
    await removeSavedButton(card(page, OSTERIA), OSTERIA.name).click();

    await undoOrCancelButton(page).click();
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
        onListRequest(page, (route) => route.fulfill(savedListReply([OSTERIA, TUSCAN_PLACE]))),
    });
    await expect(otherRegionName(card(page, TUSCAN_PLACE))).toBeVisible();

    await regionFilter(page, OTHER_REGION).click();

    await expect(card(page, OSTERIA)).toHaveCount(0);
    await expect(card(page, TUSCAN_PLACE)).toBeVisible();
    await expect(otherRegionName(card(page, TUSCAN_PLACE))).toHaveCount(0);
    await regionFilter(page, OTHER_REGION).click();
    await redraw(page);
    await expect(regionFilter(page, OTHER_REGION)).toHaveAttribute('aria-selected', 'true');
    await regionFilter(page, 'Tutte').click();
    await expect(card(page, OSTERIA)).toBeVisible();
  });

  test('filters that match nothing can be reset', async ({ page }) => {
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route) => route.fulfill(savedListReply([OSTERIA, TUSCAN_PLACE]))),
    });
    await categoryFilter(page, 'Luogo').click();
    await regionFilter(page, HOME_REGION).click();
    await expect(nothingMatches(page)).toBeVisible();

    await mainContent(page).getByRole('button', { name: 'Azzera filtri' }).click();

    await expect(categoryFilter(page, 'Tutti')).toHaveAttribute('aria-selected', 'true');
    await expect(regionFilter(page, 'Tutte')).toHaveAttribute('aria-selected', 'true');
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(card(page, TUSCAN_PLACE)).toBeVisible();
  });

  test('removing the last place of a filtered category offers to reset', async ({ page }) => {
    await openSaved(page);
    await categoryFilter(page, 'Museo').click();

    await removeSavedButton(card(page, MUSEUM), MUSEUM.name).click();

    await expect(nothingMatches(page)).toBeVisible();
    await undoOrCancelButton(page).click();
    await expect(categoryFilter(page, 'Museo')).toHaveAttribute('aria-selected', 'true');
    await expect(card(page, MUSEUM)).toBeVisible();
  });

  test('an empty collection invites to the chat', async ({ page }) => {
    await openSaved(page, {
      intercept: () => onListRequest(page, (route) => route.fulfill(savedListReply([]))),
    });
    await expect(headingNamed(mainContent(page), 'Non hai ancora salvato nulla')).toBeVisible();

    await linkNamed(mainContent(page), 'Vai alla chat').click();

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
    await expect(skeletons(mainContent(page)).first()).toBeVisible();
    answer.release();
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(skeletons(mainContent(page))).toHaveCount(0);
  });

  test('a failed load keeps offering a retry until one succeeds', async ({ page }) => {
    let attempts = 0;
    let isServerDown = true;
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route) => {
          attempts++;
          return isServerDown ? route.fulfill(serverRefusal()) : route.fallback();
        }),
    });
    await expect(pageError(page)).toContainText('Impossibile caricare i salvati');
    // The page may have asked more than once by now, as the region list arrives after the start.
    await page.waitForLoadState('networkidle');
    const attemptsOnArrival = attempts;

    await retryButton(page).click();
    await expect.poll(() => attempts).toBe(attemptsOnArrival + 1);
    await expect(pageError(page)).toBeVisible();

    isServerDown = false;
    await retryButton(page).click();
    await expect(card(page, OSTERIA)).toBeVisible();
    await expect(pageError(page)).toHaveCount(0);
  });

  test('Carica altri adds the next page', async ({ page }) => {
    const offsets: number[] = [];
    await openSaved(page, {
      intercept: () =>
        onListRequest(page, (route, offset) => {
          offsets.push(offset);
          return route.fulfill(savedListReply([offset === 0 ? OSTERIA : MUSEUM], 2));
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
          if (offset === 0) return route.fulfill(savedListReply([OSTERIA], 2));
          nextPageRequests++;
          if (nextPageRequests > 1) return route.fulfill(savedListReply([MUSEUM], 2));
          await answer.released;
          await route.fulfill(serverRefusal());
        }),
    });

    await loadMoreButton(page).click();
    await expect(mainContent(page).getByText('Caricamento…')).toBeVisible();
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
    const { requests } = await openSaved(page, { width: PHONE_WIDTH });
    await openDetail(page, OSTERIA);

    const restingPlace = await swipeDown(detailHeading(page, OSTERIA));

    // Left down, so that the sheet slides out from under the finger instead of jumping back first.
    expect(restingPlace).toBe(`0px ${PAST_THE_SWIPE_THRESHOLD_PX}px`);
    await expect(bottomSheet(page)).toHaveCount(0);
    await expect(card(page, OSTERIA)).toBeVisible();
    expect(savedItemRequests(requests, 'DELETE')).toHaveLength(0);
  });
});
