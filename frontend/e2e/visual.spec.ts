import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accountEmail,
  anyLog,
  buttons,
  detailsButton,
  emailField,
  firstPasswordInput,
  firstSavedPlace,
  FORGOT_PASSWORD_PATH,
  headingNamed,
  headings,
  LANDING_PATH,
  LOGIN_PATH,
  openDialog,
  otherRegionName,
  PLACE_PATH,
  PROFILE_PATH,
  QUESTION,
  REGION_PATH,
  SAVED_PATH,
  shownTextArea,
  UNKNOWN_PATH,
  UPDATE_PASSWORD_PATH,
} from './support/app-elements';
import { mockBackend } from './support/mock-backend';
import { CHAT_ANSWER, POIS, SAVED_ITEMS } from './support/mock-data';
import { redraw } from './support/open-app';
import {
  DESKTOP_WIDTH,
  EXPANDED_WIDTH,
  MEDIUM_WIDTH,
  PHONE_WIDTH,
  VIEWPORT_HEIGHT,
  WIDTHS_ARE_SET_HERE,
} from './support/viewports';

const SHOTS_SET = process.env['SHOTS_SET'];
const WIDTHS = [PHONE_WIDTH, MEDIUM_WIDTH, EXPANDED_WIDTH, DESKTOP_WIDTH];
const MAX_HEIGHT = 6000;
// A sheet sized in dvh grows with the viewport, so one pass does not absorb all it hides.
const MAX_GROWTH_PASSES = 8;
const THEMES = ['light', 'dark'] as const;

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
  });
  // Under reduced motion a resized `dvh` layout keeps its old height until the next frame.
  await redraw(page);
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
  let height = VIEWPORT_HEIGHT;
  for (let pass = 0; pass < MAX_GROWTH_PASSES && height < MAX_HEIGHT; pass++) {
    const hidden = await hiddenHeight(page);
    if (hidden === 0) return;
    height = Math.min(height + hidden, MAX_HEIGHT);
    await page.setViewportSize({ width, height });
    await settle(page);
  }
}

// The first button in the log is a suggested prompt, so seeing it means they have loaded.
const suggestedPrompts = showing((page) => buttons(anyLog(page)).first());

async function askOnEitherApp(page: Page): Promise<void> {
  // An answer that arrives before the prompts do gets no follow-up suggestions.
  await suggestedPrompts(page);
  await shownTextArea(page).fill(QUESTION);
  await shownTextArea(page).press('Enter');
  await expect(anyLog(page).getByText(CHAT_ANSWER.sources[0].title)).toBeVisible();
}

// The one step that depends on how a saved place is presented.
async function openSavedDetail(page: Page): Promise<void> {
  const [{ name, description }] = SAVED_ITEMS;
  await detailsButton(page, name).click();
  await expect(openDialog(page).filter({ hasText: description })).toBeVisible();
  // A pointer left over the detail would photograph one of its buttons as hovered.
  await page.mouse.move(0, 0);
}

const SCREENS: Screen[] = [
  {
    name: 'login',
    path: LOGIN_PATH,
    signedIn: false,
    reach: showing((page) => headings(page).first()),
  },
  {
    name: 'forgot-password',
    path: FORGOT_PASSWORD_PATH,
    signedIn: false,
    reach: showing(emailField),
  },
  {
    name: 'update-password',
    path: UPDATE_PASSWORD_PATH,
    reach: showing(firstPasswordInput),
  },
  { name: 'chat-empty', path: '/', reach: suggestedPrompts },
  { name: 'chat-answer', path: '/', reach: askOnEitherApp },
  { name: 'saved', path: SAVED_PATH, reach: showing(firstSavedPlace) },
  { name: 'saved-detail', path: SAVED_PATH, reach: openSavedDetail },
  {
    name: 'italiapedia',
    path: LANDING_PATH,
    reach: showing((page) => otherRegionName(page).filter({ visible: true }).first()),
  },
  {
    name: 'italiapedia-region',
    path: REGION_PATH,
    reach: showing((page) => page.getByText(POIS[0].name).first()),
  },
  {
    name: 'italiapedia-poi',
    path: PLACE_PATH,
    reach: showing((page) => headingNamed(page, POIS[0].name)),
  },
  {
    name: 'profile',
    path: PROFILE_PATH,
    reach: showing((page) => accountEmail(page).first()),
  },
  {
    name: 'not-found',
    path: UNKNOWN_PATH,
    reach: showing((page) => headings(page).first()),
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
  await expect(anyLog(page)).toBeVisible();
});

test.describe('reference screenshots', () => {
  test.skip(!SHOTS_SET, 'Set SHOTS_SET to take them, so that a plain run keeps the baseline');
  test.skip(({ isMobile }) => isMobile, WIDTHS_ARE_SET_HERE);

  for (const screen of SCREENS) {
    for (const width of WIDTHS) {
      for (const theme of THEMES) {
        const shot = `${screen.name}-${width}-${theme}`;
        test(shot, async ({ page }) => {
          await mockBackend(page, { theme, signedIn: screen.signedIn });
          await makeRandomRepeatable(page);
          // An entry animation leaves text rasterised slightly differently from run to run.
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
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
