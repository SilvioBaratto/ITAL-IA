import { expect, test, type Page } from '@playwright/test';
import { mockBackend } from './support/mock-backend';
import { CHAT_ANSWER } from './support/mock-data';

// The journeys that every visitor makes, run by both the desktop and the phone project.

const QUESTION = 'Quali vini bianchi mi consigli?';
const SUGGESTED_PROMPT = 'Top cose da vedere a Trieste';
const HOME_REGION = 'Friuli Venezia Giulia';
const OTHER_REGION = 'Toscana';
const THEME_KEY = 'italia-theme';
const DARK_CLASS = /\bdark\b/;

const [SOURCE] = CHAT_ANSWER.sources;
const [PLACE] = CHAT_ANSWER.map_links;
const [LINK] = CHAT_ANSWER.links;
const [PICTURE] = CHAT_ANSWER.images;
const [TABLE] = CHAT_ANSWER.tables;

const mainContent = (page: Page) => page.locator('#main-content');
const log = (page: Page) => page.getByRole('log', { name: 'Messaggi della chat' });
const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });
const emptyChat = (page: Page, region = HOME_REGION) =>
  log(page).getByRole('heading', { level: 1, name: `Scopri ${region}` });
const suggestedPrompt = (page: Page) => log(page).getByRole('button', { name: SUGGESTED_PROMPT });
const answerSource = (page: Page) =>
  log(page).getByRole('listitem').filter({ hasText: SOURCE.title });
const navigationLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('link', { name });
const regionButton = (page: Page) => page.getByRole('button', { name: /cambia regione/i });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Scegli la regione' });
const regionSearch = (page: Page) => picker(page).getByRole('searchbox', { name: 'Cerca regione' });
const regionOptions = (page: Page) => picker(page).getByRole('option');
const regionOption = (page: Page, name: string) => picker(page).getByRole('option', { name });

async function openChat(page: Page): Promise<void> {
  await mockBackend(page);
  await page.goto('/');
  // The shell moves focus to the page shortly after it loads, which would undo an earlier focus.
  await expect(mainContent(page)).toBeFocused();
  // An answer that arrives before the prompts do gets no follow-up suggestions.
  await expect(suggestedPrompt(page)).toBeVisible();
}

async function askAQuestion(page: Page): Promise<void> {
  await composer(page).fill(QUESTION);
  await page.getByRole('button', { name: 'Invia messaggio' }).click();
  await expect(answerSource(page)).toBeVisible();
}

async function chooseRegion(page: Page, name: string): Promise<void> {
  await regionButton(page).click();
  await regionOption(page, name).click();
  await expect(picker(page)).toHaveCount(0);
}

async function openPickerByKeyboard(page: Page): Promise<void> {
  await regionButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(regionSearch(page)).toBeFocused();
}

const themeChoice = (page: Page, name: string) => page.getByRole('menuitemradio', { name });

/** The phone keeps the theme control in the account menu, wider windows in the side navigation. */
async function openThemeMenu(page: Page, isMobile: boolean, control: string): Promise<void> {
  if (isMobile) {
    await page.getByRole('button', { name: 'Menu account' }).click();
    await page.getByRole('menuitem', { name: control }).click();
  } else {
    await page.getByRole('button', { name: control }).click();
  }
}

async function chooseTheme(
  page: Page,
  isMobile: boolean,
  { control, choice }: { control: string; choice: string },
): Promise<void> {
  await openThemeMenu(page, isMobile, control);
  await themeChoice(page, choice).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

test('the navigation moves between the chat and the saved places', async ({ page, isMobile }) => {
  await openChat(page);
  await expect(page.getByTestId(isMobile ? 'nav-bar' : 'sidebar')).toBeVisible();

  await navigationLink(page, 'Salvati').click();
  await expect(page).toHaveURL('/saved');
  await expect(page.getByRole('heading', { level: 1, name: 'Salvati' })).toBeVisible();
  await navigationLink(page, 'Chat').click();

  await expect(page).toHaveURL('/');
  await expect(emptyChat(page)).toBeVisible();
});

test('a suggested question brings a rich answer that never widens the page', async ({ page }) => {
  await openChat(page);

  await suggestedPrompt(page).click();

  await expect(answerSource(page)).toBeVisible();
  await expect(log(page).getByText('Fonti')).toBeVisible();
  await expect(log(page).getByRole('img', { name: PICTURE.alt })).toBeVisible();
  await expect(log(page).getByRole('link', { name: LINK.text })).toBeVisible();
  await expect(log(page).getByRole('link', { name: new RegExp(PLACE.place_name) })).toBeVisible();
  await expect(log(page).getByRole('table', { name: TABLE.title })).toBeVisible();
  await expect(composer(page)).toBeVisible();
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('a place saved from the chat is listed under Salvati and can be removed', async ({ page }) => {
  await openChat(page);
  await askAQuestion(page);

  await log(page)
    .getByRole('button', { name: `Salva ${PLACE.place_name} nei preferiti` })
    .click();
  await expect(page.locator('.app-toast')).toBeVisible();
  await navigationLink(page, 'Salvati').click();

  const removeButton = page.getByRole('button', {
    name: `Rimuovi ${PLACE.place_name} dai salvati`,
  });
  await removeButton.click();
  await expect(removeButton).toHaveCount(0);
});

test('the chosen region names the empty chat and is kept for the next visit', async ({ page }) => {
  await openChat(page);

  await regionButton(page).click();
  await expect(regionOption(page, HOME_REGION)).toHaveAttribute('aria-selected', 'true');
  await regionSearch(page).fill(OTHER_REGION);
  await regionOption(page, OTHER_REGION).click();

  await expect(picker(page)).toHaveCount(0);
  await expect(regionButton(page)).toContainText(OTHER_REGION);
  await expect(emptyChat(page, OTHER_REGION)).toBeVisible();
  await page.reload();
  await expect(regionButton(page)).toContainText(OTHER_REGION);
});

test('the picker is a sheet on the phone, and Chiudi closes it', async ({ page, isMobile }) => {
  await openChat(page);

  await regionButton(page).click();
  const containerTag = isMobile ? 'mat-bottom-sheet-container' : 'mat-dialog-container';
  await expect(page.locator(containerTag)).toBeVisible();
  await expect(regionSearch(page)).toBeFocused();
  await expect(regionOption(page, HOME_REGION)).toBeVisible();
  await picker(page).getByRole('button', { name: 'Chiudi' }).click();

  await expect(picker(page)).toHaveCount(0);
  await expect(regionButton(page)).toContainText(HOME_REGION);
});

test('arrow keys move through the regions, and Escape gives focus back', async ({ page }) => {
  await openChat(page);
  await openPickerByKeyboard(page);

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

test('a region is chosen with Enter, and focus returns to the region button', async ({ page }) => {
  await openChat(page);
  await openPickerByKeyboard(page);
  await regionSearch(page).fill(OTHER_REGION);
  // ArrowDown before the list is redrawn would focus an option that is about to go away.
  await expect(regionOptions(page)).toHaveCount(1);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  await expect(picker(page)).toHaveCount(0);
  await expect(regionButton(page)).toContainText(OTHER_REGION);
  await expect(regionButton(page)).toBeFocused();
});

test('focus cannot leave the open picker', async ({ page }) => {
  await openChat(page);
  await openPickerByKeyboard(page);

  // Back from the search field is the close button, and one step further the focus trap wraps.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');

  await expect(picker(page).locator(':focus')).toHaveCount(1);
});

test('changing the region starts the conversation over, for good', async ({ page }) => {
  await openChat(page);
  await askAQuestion(page);

  await chooseRegion(page, OTHER_REGION);
  await expect(emptyChat(page, OTHER_REGION)).toBeVisible();
  await chooseRegion(page, HOME_REGION);

  await expect(emptyChat(page)).toBeVisible();
  await expect(log(page).getByText(QUESTION)).toHaveCount(0);
});

test('a chosen theme stays when the system changes, until it follows the system again', async ({
  page,
  isMobile,
}) => {
  await openChat(page);
  const documentRoot = page.locator('html');
  const storedTheme = () => page.evaluate((key) => localStorage.getItem(key), THEME_KEY);
  await expect(documentRoot).not.toHaveClass(DARK_CLASS);

  await chooseTheme(page, isMobile, { control: 'Tema: come il sistema', choice: 'Chiaro' });
  expect(await storedTheme()).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(mainContent(page)).toBeFocused();
  await expect(documentRoot).not.toHaveClass(DARK_CLASS);

  await chooseTheme(page, isMobile, { control: 'Tema: chiaro', choice: 'Come il sistema' });
  await expect(documentRoot).toHaveClass(DARK_CLASS);
  expect(await storedTheme()).toBe('system');

  await chooseTheme(page, isMobile, { control: 'Tema: come il sistema', choice: 'Scuro' });
  expect(await storedTheme()).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(documentRoot).toHaveClass(DARK_CLASS);
});

test('the theme menu checks the current choice, also by keyboard', async ({ page, isMobile }) => {
  await openChat(page);
  await openThemeMenu(page, isMobile, 'Tema: come il sistema');
  const checkMark = (name: string) => themeChoice(page, name).locator('svg');

  for (const [name, checked] of [
    ['Come il sistema', true],
    ['Chiaro', false],
    ['Scuro', false],
  ] as const) {
    await expect(themeChoice(page, name)).toHaveAttribute('aria-checked', String(checked));
    await expect(checkMark(name)).toBeVisible({ visible: checked });
  }
  await themeChoice(page, 'Scuro').focus();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.locator('html')).toHaveClass(DARK_CLASS);
});
