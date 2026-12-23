import { expect, type Page } from '@playwright/test';
import { environment } from '../../src/environments/environment';
import {
  HAS_TEST_ACCOUNT,
  NEEDS_TEST_ACCOUNT,
  signIn,
  test,
  type Session,
} from './support/account';

// Journeys of a signed-in user against the real backend and the real model, so nothing here may
// depend on what an answer says.

const SUGGESTED_PROMPT = 'Top cose da vedere a Trieste';
const HOME_REGION = 'Friuli Venezia Giulia';
const SAVE_BUTTON_NAME = /^Salva .+ nei preferiti$/;
/** The most saved items the API returns at once. */
const SAVED_PAGE_SIZE = 100;
const DARK_CLASS = /\bdark\b/;

test.skip(!HAS_TEST_ACCOUNT, NEEDS_TEST_ACCOUNT);
// A trace would record the password that signs in.
test.use({ trace: 'off' });

const log = (page: Page) => page.getByRole('log', { name: 'Messaggi della chat' });
const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });
const sendButton = (page: Page) => page.getByRole('button', { name: 'Invia messaggio' });
const emptyChat = (page: Page, region = HOME_REGION) =>
  log(page).getByRole('heading', { level: 1, name: `Scopri ${region}` });
const userMessage = (page: Page, text: string) =>
  log(page).locator('.user-bubble', { hasText: text });
const navigationLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('link', { name });
const regionButton = (page: Page) => page.getByRole('button', { name: /cambia regione/i });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Scegli la regione' });
const regionSearch = (page: Page) => picker(page).getByRole('searchbox', { name: 'Cerca regione' });
const regionOptions = (page: Page) => picker(page).getByRole('option');
const regionOption = (page: Page, name: string) => picker(page).getByRole('option', { name });

async function chooseRegion(page: Page, name: string): Promise<void> {
  await regionButton(page).click();
  await regionOption(page, name).click();
  await expect(picker(page)).toHaveCount(0);
}

/** Sends what `send` sends and waits until the model has finished answering it. */
async function answerTo(page: Page, send: () => Promise<void>): Promise<void> {
  const stream = page.waitForResponse(/\/api\/v1\/chat\/stream$/);
  await send();
  await (await stream).finished();
  await expect(log(page).locator('.typing, .cursor')).toHaveCount(0);
  await expect(log(page).getByRole('alert')).toHaveCount(0);
  await expect(log(page).locator('app-chat-answer').last()).not.toBeEmpty();
}

async function ask(page: Page, question: string): Promise<void> {
  await composer(page).fill(question);
  await answerTo(page, () => sendButton(page).click());
}

async function savedNames(page: Page, session: Session): Promise<Set<string>> {
  const names = new Set<string>();
  let total = 1;
  for (let offset = 0; offset < total; offset += SAVED_PAGE_SIZE) {
    const response = await page.request.get(`${environment.apiUrl}saved-items`, {
      headers: { authorization: `Bearer ${session.access_token}` },
      params: { limit: SAVED_PAGE_SIZE, offset },
    });
    expect(response.ok()).toBe(true);
    const saved = (await response.json()) as { data: { name: string }[]; total: number };
    saved.data.forEach(({ name }) => names.add(name));
    total = saved.total;
  }
  return names;
}

/**
 * Saves a place of an answer and returns its name. Only a place the account has not saved is taken,
 * as saving and removing one of its own would lose it. Skips the test when the answer has none.
 */
async function saveAPlace(page: Page, session: Session): Promise<string> {
  await ask(page, 'Quali sono le migliori attrazioni da visitare a Trieste?');
  const taken = await savedNames(page, session);
  const labels = await log(page)
    .getByRole('button', { name: SAVE_BUTTON_NAME })
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')!));
  const name = labels
    .map((label) => label.replace(/^Salva /, '').replace(/ nei preferiti$/, ''))
    .find((offered) => !taken.has(offered));
  test.skip(!name, 'The answer offers no place that is not saved already');

  const stored = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('saved-items'),
  );
  await log(page)
    .getByRole('button', { name: `Salva ${name} nei preferiti` })
    .first()
    .click();
  expect((await stored).ok()).toBe(true);
  return name!;
}

test.describe('chat', () => {
  // A real model takes its time.
  test.slow();

  test('signs in to the chat', async ({ page }) => {
    await signIn(page);

    await expect(emptyChat(page)).toBeVisible();
    await expect(navigationLink(page, 'Chat')).toBeVisible();
  });

  test('answers a suggested question', async ({ page }) => {
    await signIn(page);

    await answerTo(page, () => log(page).getByRole('button', { name: SUGGESTED_PROMPT }).click());

    await expect(log(page).locator('app-chat-answer')).toContainText(/\S{3,}/);
  });

  test('an answer carries rich content', async ({ page }) => {
    await signIn(page);

    await ask(page, 'Quali sono i migliori ristoranti di Trieste?');

    const richContent = log(page).locator('app-chat-answer').locator('img, a[href], table');
    await expect(richContent.first()).toBeAttached();
  });

  test('the composer and an answer fit a phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phone only');
    await signIn(page);
    await expect(composer(page)).toBeVisible();

    await ask(page, 'Parlami del Castello di Miramare');

    const contentWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(contentWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
  });

  test('a new chat clears the conversation', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop only: the button is in the sidebar');
    await signIn(page);
    const question = 'Cosa vedere a Udine?';
    await ask(page, question);

    await page.getByRole('button', { name: 'Nuova chat' }).click();

    await expect(emptyChat(page)).toBeVisible();
    await expect(userMessage(page, question)).toHaveCount(0);
  });

  test('changing the region starts the conversation over', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop only: the region button is in the sidebar');
    await signIn(page);
    const question = 'Parlami di Trieste';
    await ask(page, question);

    await chooseRegion(page, 'Toscana');
    await expect(emptyChat(page, 'Toscana')).toBeVisible();
    await chooseRegion(page, HOME_REGION);

    await expect(emptyChat(page)).toBeVisible();
    await expect(userMessage(page, question)).toHaveCount(0);
  });

  test('a follow-up suggestion asks the next question', async ({ page }) => {
    await signIn(page);
    await ask(page, 'Parlami di Trieste');
    const followUp = log(page)
      .getByRole('group', { name: 'Domande suggerite' })
      .getByRole('button')
      .first();
    const suggestion = (await followUp.textContent())!.trim();

    await followUp.click();

    await expect(userMessage(page, suggestion)).toBeVisible();
  });
});

test.describe('saved places', () => {
  test.slow();

  test('a place saved from an answer is listed, and can be removed', async ({ page }) => {
    const session = await signIn(page);
    const name = await saveAPlace(page, session);

    await navigationLink(page, 'Salvati').click();
    const remove = page.getByRole('button', { name: `Rimuovi ${name} dai salvati` });
    const removed = page.waitForResponse((response) => response.request().method() === 'DELETE');
    await remove.first().click();

    expect((await removed).ok()).toBe(true);
    await expect(remove).toHaveCount(0);
  });

  test('saving a place is confirmed with a notice', async ({ page }) => {
    const session = await signIn(page);

    await saveAPlace(page, session);

    await expect(page.locator('app-toast-snackbar')).toContainText('Salvato nei preferiti');
  });
});

test.describe('navigation on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone only');
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('the bottom bar moves between Chat and Salvati', async ({ page }) => {
    await navigationLink(page, 'Salvati').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Salvati' })).toBeVisible();
    await navigationLink(page, 'Chat').click();

    await expect(page).toHaveURL('/');
  });

  test('the region button opens a sheet that can be closed', async ({ page }) => {
    await regionButton(page).click();
    await expect(page.locator('mat-bottom-sheet-container')).toBeVisible();
    await expect(regionSearch(page)).toBeVisible();
    await expect(regionOptions(page).first()).toBeVisible();

    await picker(page).getByRole('button', { name: 'Chiudi' }).click();

    await expect(picker(page)).toHaveCount(0);
  });

  test('a region chosen in the sheet heads the chat', async ({ page }) => {
    await chooseRegion(page, 'Lazio');

    await expect(emptyChat(page, 'Lazio')).toBeVisible();
    await expect(regionButton(page)).toContainText('Lazio');
  });

  test('the sheet takes the focus and closes with Escape', async ({ page }) => {
    await regionButton(page).click();
    await expect(regionSearch(page)).toBeFocused();

    await page.keyboard.press('Escape');

    await expect(picker(page)).toHaveCount(0);
  });
});

test.describe('desktop controls', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop only: these are in the sidebar');
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('a chosen region stays after a reload', async ({ page }) => {
    await regionButton(page).click();
    await regionSearch(page).fill('Toscana');
    await regionOption(page, 'Toscana').click();
    await expect(emptyChat(page, 'Toscana')).toBeVisible();

    await page.reload();

    await expect(regionButton(page)).toContainText('Toscana');
  });

  test('the picker is walked with the arrows and left with Escape', async ({ page }) => {
    await regionButton(page).click();
    await expect(regionSearch(page)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(regionOptions(page).first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(regionOptions(page).nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(regionOptions(page).first()).toBeFocused();

    await page.keyboard.press('Escape');

    await expect(picker(page)).toHaveCount(0);
    await expect(regionButton(page)).toBeFocused();
  });

  test('a region is chosen with Enter', async ({ page }) => {
    await regionButton(page).click();
    await regionSearch(page).fill('Lazio');
    // ArrowDown before the list is redrawn would focus an option that is about to go away.
    await expect(regionOptions(page)).toHaveCount(1);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    await expect(picker(page)).toHaveCount(0);
    await expect(regionButton(page)).toContainText('Lazio');
    await expect(regionButton(page)).toBeFocused();
  });

  test('the theme is chosen from the menu and remembered', async ({ page }) => {
    await page.getByRole('button', { name: 'Tema: come il sistema' }).click();
    await page.getByRole('menuitemradio', { name: 'Scuro' }).click();
    await expect(page.locator('html')).toHaveClass(DARK_CLASS);

    await page.reload();

    await expect(page.locator('html')).toHaveClass(DARK_CLASS);
    await expect(page.getByRole('button', { name: 'Tema: scuro' })).toBeVisible();
  });
});
