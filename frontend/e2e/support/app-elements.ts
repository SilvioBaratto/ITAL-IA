import { expect, type Page } from '@playwright/test';
import { SESSION_SECONDS, SUPABASE_STORAGE_KEY } from './mock-backend';

// What a spec of the fake backend and its counterpart in `e2e/real/` both drive: the app's elements
// and the values and requests that go with them.

export const HOME_REGION = 'Friuli Venezia Giulia';
export const OTHER_REGION = 'Toscana';
export const SUGGESTED_PROMPT = 'Top cose da vedere a Trieste';
export const DARK_CLASS = /\bdark\b/;
export const NEW_PASSWORD = 'Password123!';
export const OTHER_PASSWORD = 'DifferentPassword!';
export const BAD_REQUEST = 400;
export const UNAUTHORIZED_REPLY = { status: 401, json: { message: 'Unauthorized' } };
export const REFRESH_REQUEST = /\/auth\/v1\/token\?grant_type=refresh_token/;
export const SAVED_REQUEST = /\/api\/v1\/saved-items/;
export const ANY_API_REQUEST = /\/api\/v1\//;
export const GUEST_PAGES = ['/login', '/auth/forgot-password'];
export const RENEWED_TOKEN = 'renewed-token';

/**
 * Builds what Supabase answers when it renews a session.
 *
 * @param user - the user the session belongs to
 * @returns a session whose access token is `RENEWED_TOKEN`
 */
export const renewedSession = (user: object) => ({
  access_token: RENEWED_TOKEN,
  refresh_token: 'renewed-refresh-token',
  token_type: 'bearer',
  expires_in: SESSION_SECONDS,
  user,
});

/** The `html` element, which carries the theme's class. */
export const documentRoot = (page: Page) => page.locator('html');
/** The page's main landmark. */
export const mainLandmark = (page: Page) => page.getByRole('main');
/** A destination in whichever form of the main navigation the window shows. */
export const navigationLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('link', { name });

/** The chat's conversation, which holds the welcome screen while it is empty. */
export const log = (page: Page) => page.getByRole('log', { name: 'Messaggi della chat' });
/** The field a question is typed in. */
export const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });
/** The button that sends what the composer holds. */
export const sendButton = (page: Page) => page.getByRole('button', { name: 'Invia messaggio' });
/** The heading of an empty conversation about `region`. */
export const emptyChat = (page: Page, region = HOME_REGION) =>
  log(page).getByRole('heading', { level: 1, name: `Scopri ${region}` });
/** The welcome screen's prompt that asks `SUGGESTED_PROMPT`. */
export const suggestedPrompt = (page: Page) =>
  log(page).getByRole('button', { name: SUGGESTED_PROMPT });
/** The button of an answer that saves `place`. */
export const saveButton = (page: Page, place: string) =>
  log(page).getByRole('button', { name: `Salva ${place} nei preferiti` });

/** The title of the saved places page. */
export const savedHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Salvati' });
/** The button that removes `place` from the saved places. */
export const removeSavedButton = (page: Page, place: string) =>
  page.getByRole('button', { name: `Rimuovi ${place} dai salvati` });

/** The control that names the region and opens the picker. */
export const regionButton = (page: Page) => page.getByRole('button', { name: /cambia regione/i });
/** The open region picker, a sheet or a dialog depending on the window. */
export const picker = (page: Page) => page.getByRole('dialog', { name: 'Scegli la regione' });
/** The picker's search field. */
export const regionSearch = (page: Page) =>
  picker(page).getByRole('searchbox', { name: 'Cerca regione' });
/** The regions the picker currently lists. */
export const regionOptions = (page: Page) => picker(page).getByRole('option');
/** The picker's entry for one region. */
export const regionOption = (page: Page, name: string) =>
  picker(page).getByRole('option', { name });
/** The picker's close button. */
export const closePickerButton = (page: Page) =>
  picker(page).getByRole('button', { name: 'Chiudi' });

/**
 * Picks a region and waits for the picker to close.
 *
 * @param page - a page that shows the region button
 * @param name - the region as the picker lists it
 */
export async function chooseRegion(page: Page, name: string): Promise<void> {
  await regionButton(page).click();
  await regionOption(page, name).click();
  await expect(picker(page)).toHaveCount(0);
}

/** The control that opens the theme menu; its name states the current choice. */
export const themeControl = (page: Page, name: string) => page.getByRole('button', { name });
/** One choice of the open theme menu. */
export const themeChoice = (page: Page, name: string) => page.getByRole('menuitemradio', { name });

/** The only way of signing in that the app offers. */
export const googleButton = (page: Page) => page.getByRole('button', { name: 'Accedi con Google' });
/** The side navigation's sign-out; the phone has it in the account menu instead. */
export const signOutButton = (page: Page) => page.getByRole('button', { name: 'Esci' });
/** Reads the session supabase-js has stored, `null` when there is none. */
export const storedSession = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), SUPABASE_STORAGE_KEY);

/** The title of the page that sets a new password. */
export const newPasswordHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Nuova password' });
/** The field for the new password. */
export const newPasswordField = (page: Page) => page.getByLabel('Nuova password');
/** The field that repeats the new password. */
export const confirmPasswordField = (page: Page) => page.getByLabel('Conferma password');
/** The button that submits the new password. */
export const updatePasswordButton = (page: Page) =>
  page.getByRole('button', { name: 'Aggiorna la password' });
/** The message shown when the two passwords differ. */
export const mismatchError = (page: Page) => page.getByText('Le password non coincidono');
/** The confirmation shown once the password has changed. */
export const passwordUpdatedNotice = (page: Page) =>
  mainLandmark(page).getByText('Password aggiornata');
