import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockBackend } from './support/mock-backend';
import { CHAT_ANSWER, FAKE_USER, POIS, SAVED_ITEMS } from './support/mock-data';

const SHOTS_SET = process.env['SHOTS_SET'];
const WIDTHS = [390, 700, 1024, 1440];
const MIN_HEIGHT = 844;
const MAX_HEIGHT = 6000;
// A sheet sized in dvh grows with the viewport, so one pass does not absorb all it hides.
const MAX_GROWTH_PASSES = 8;
const THEMES = ['light', 'dark'] as const;
const REGION_PATH = '/italiapedia/friuli-venezia-giulia';

interface Screen {
  name: string;
  path: string;
  signedIn?: boolean;
  /** Brings the loaded page into the state to photograph and waits until it shows. */
  reach: (page: Page) => Promise<void>;
}

const showing = (locate: (page: Page) => Locator) => async (page: Page) => {
  await expect(locate(page)).toBeVisible();
};

// By element rather than by name, so that the spec also runs on the app it was first taken from,
// which hid a second composer.
const composer = (page: Page) => page.locator('textarea:visible');

// Waits for what a screenshot would otherwise catch half-loaded or still moving.
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
    // `decode()` rejects at once for a lazy image that has not started loading, so wait for events.
    await Promise.all(
      Array.from(document.images, (image) => {
        image.loading = 'eager';
        if (image.complete) return undefined;
        return new Promise((resolve) => {
          image.addEventListener('load', resolve, { once: true });
          image.addEventListener('error', resolve, { once: true });
        });
      }),
    );
    // Under reduced motion a resized `dvh` layout keeps its old height until the next frame.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

// How much the most overflowing vertical scroll container still hides.
function hiddenHeight(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(
      0,
      ...Array.from(document.querySelectorAll('*'))
        .filter((element) => /auto|scroll/.test(getComputedStyle(element).overflowY))
        .map((element) => element.scrollHeight - element.clientHeight),
    ),
  );
}

// `fullPage` follows the document only, and this app scrolls inside its own containers.
async function growViewportToContent(page: Page, width: number): Promise<void> {
  let height = MIN_HEIGHT;
  for (let pass = 0; pass < MAX_GROWTH_PASSES && height < MAX_HEIGHT; pass++) {
    const hidden = await hiddenHeight(page);
    if (hidden === 0) return;
    height = Math.min(height + hidden, MAX_HEIGHT);
    await page.setViewportSize({ width, height });
    await settle(page);
  }
}

// The first button in the log is a suggested prompt, so seeing it means they have loaded.
const suggestedPrompts = showing((page) => page.getByRole('log').getByRole('button').first());

async function askAQuestion(page: Page): Promise<void> {
  // An answer that arrives before the prompts do gets no follow-up suggestions.
  await suggestedPrompts(page);
  await composer(page).fill('Quali vini bianchi mi consigli?');
  await composer(page).press('Enter');
  await expect(page.getByRole('log').getByText(CHAT_ANSWER.sources[0].title)).toBeVisible();
}

// The one step that depends on how a saved place is presented.
async function openSavedDetail(page: Page): Promise<void> {
  const [{ name, description }] = SAVED_ITEMS;
  await page.getByRole('button', { name: `Vedi dettagli di ${name}` }).click();
  await expect(page.getByRole('dialog').filter({ hasText: description })).toBeVisible();
  // A pointer left over the detail would photograph one of its buttons as hovered.
  await page.mouse.move(0, 0);
}

const SCREENS: Screen[] = [
  {
    name: 'login',
    path: '/login',
    signedIn: false,
    reach: showing((page) => page.getByRole('heading').first()),
  },
  {
    name: 'forgot-password',
    path: '/auth/forgot-password',
    signedIn: false,
    reach: showing((page) => page.locator('input[type="email"]')),
  },
  {
    name: 'update-password',
    path: '/auth/update-password',
    reach: showing((page) => page.locator('input[type="password"]').first()),
  },
  { name: 'chat-empty', path: '/', reach: suggestedPrompts },
  { name: 'chat-answer', path: '/', reach: askAQuestion },
  { name: 'saved', path: '/saved', reach: showing((page) => page.getByText(SAVED_ITEMS[0].name)) },
  { name: 'saved-detail', path: '/saved', reach: openSavedDetail },
  {
    name: 'italiapedia',
    path: '/italiapedia',
    reach: showing((page) => page.getByText('Toscana').filter({ visible: true }).first()),
  },
  {
    name: 'italiapedia-region',
    path: REGION_PATH,
    reach: showing((page) => page.getByText(POIS[0].name).first()),
  },
  {
    name: 'italiapedia-poi',
    path: `${REGION_PATH}/${POIS[0].id}`,
    reach: showing((page) => page.getByRole('heading', { name: POIS[0].name })),
  },
  {
    name: 'profile',
    path: '/profile',
    reach: showing((page) => page.getByText(FAKE_USER.email).first()),
  },
  {
    name: 'not-found',
    path: '/pagina-inesistente',
    reach: showing((page) => page.getByRole('heading').first()),
  },
];

// The chat picks follow-up suggestions at random, which would differ between two runs.
async function makeRandomRepeatable(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const modulus = 2_147_483_647;
    const multiplier = 16_807;
    let seed = 1;
    Math.random = () => {
      seed = (seed * multiplier) % modulus;
      return seed / modulus;
    };
  });
}

test('signed-in shell renders with the fake backend', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('log')).toBeVisible();
});

test.describe('reference screenshots', () => {
  test.skip(!SHOTS_SET, 'Set SHOTS_SET to take them, so that a plain run keeps the baseline');
  test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

  for (const screen of SCREENS) {
    for (const width of WIDTHS) {
      for (const theme of THEMES) {
        const shot = `${screen.name}-${width}-${theme}`;
        test(shot, async ({ page }) => {
          await mockBackend(page, { theme, signedIn: screen.signedIn });
          await makeRandomRepeatable(page);
          // An entry animation leaves text rasterised slightly differently from run to run.
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await page.setViewportSize({ width, height: MIN_HEIGHT });
          await page.goto(screen.path);
          await screen.reach(page);
          await expect(page).toHaveURL(screen.path);
          await settle(page);
          await growViewportToContent(page, width);
          await page.screenshot({
            path: `e2e-screenshots/${SHOTS_SET}/${shot}.png`,
            fullPage: true,
            animations: 'disabled',
          });
        });
      }
    }
  }
});
