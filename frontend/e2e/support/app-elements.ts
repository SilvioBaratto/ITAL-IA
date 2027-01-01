import { expect, type Locator, type Page } from '@playwright/test';
import type { StreamChunk } from '../../src/app/models/chat.model';
import { environment } from '../../src/environments/environment';
import { CHAT_ANSWER, FAKE_USER, POIS, SAVED_ITEMS } from './mock-data';

// What several specs or support modules share: the app's elements, and the values, requests and
// replies that go with them. `mock-backend.ts` imports from here, never the other way round.

export const HOME_REGION = 'Friuli Venezia Giulia';
export const OTHER_REGION = 'Toscana';
export const OTHER_REGION_ID = 'toscana';
/** The localStorage key under which the app keeps the chosen region. */
export const REGION_STORAGE_KEY = 'italia-region';
export const LANDING_PATH = '/italiapedia';
export const REGION_PATH = `${LANDING_PATH}/friuli-venezia-giulia`;
/** The page of the first faked place. */
export const PLACE_PATH = `${REGION_PATH}/${POIS[0].id}`;
export const SAVED_PATH = '/saved';
export const PROFILE_PATH = '/profile';
export const UPDATE_PASSWORD_PATH = '/auth/update-password';
/** An address the app has no page for. */
export const UNKNOWN_PATH = '/pagina-inesistente';
export const QUESTION = 'Quali vini bianchi mi consigli?';
export const SUGGESTED_PROMPT = 'Top cose da vedere a Trieste';
/** What `SUGGESTED_PROMPT` asks in full. */
export const SUGGESTED_FULL_PROMPT = 'Quali sono le migliori attrazioni da visitare a Trieste?';
/** How a link that opens a new window keeps that window away from the app. */
export const SAFE_LINK_REL = 'noopener noreferrer';
/** The element of an open bottom sheet, for code that runs inside the page. */
export const BOTTOM_SHEET_SELECTOR = 'mat-bottom-sheet-container';
export const DARK_CLASS = /\bdark\b/;
/** The class the `html` element carries while an overlay keeps the page from scrolling. */
export const SCROLL_BLOCKED_CLASS = /cdk-global-scrollblock/;
/** The ways of closing an overlay that every one of them has. */
export const OVERLAY_DISMISSALS = [
  { gesture: 'Escape', dismiss: (page: Page) => page.keyboard.press('Escape') },
  // The top corner is backdrop at every width.
  { gesture: 'a click outside', dismiss: (page: Page) => page.mouse.click(1, 1) },
];
/** Long enough for anything that would run or be sent to have done so. */
export const SETTLE_MS = 500;
export const NEW_PASSWORD = 'Password123!';
export const OTHER_PASSWORD = 'DifferentPassword!';
export const LOGIN_PATH = '/login';
/** Matches the login page whatever query it was reached with. */
export const LOGIN_URL = /\/login/;
/** What the button that asks for the reset link is called while it is sending. */
export const SENDING_LINK_LABEL = 'Invio in corso…';
export const FORGOT_PASSWORD_PATH = '/auth/forgot-password';
export const GUEST_PAGES = [LOGIN_PATH, FORGOT_PASSWORD_PATH];
/** The name of a button that saves a place; its group is the place. */
export const SAVE_LABEL = /^Salva (.+)$/;

export const OK = 200;
export const NO_CONTENT = 204;
export const NOT_FOUND = 404;
export const SERVER_ERROR = 500;
export const UNAUTHORIZED_REPLY = { status: 401, json: { message: 'Unauthorized' } };
export const INVALID_GRANT_REPLY = { status: 400, json: { error: 'invalid_grant' } };

export const DELETE_ACCOUNT_REQUEST = /\/api\/v1\/auth\/account$/;
export const SIGN_OUT_REQUEST = /\/auth\/v1\/logout/;
export const RECOVER_REQUEST = /\/auth\/v1\/recover/;
export const REFRESH_REQUEST = /\/auth\/v1\/token\?grant_type=refresh_token/;
export const SAVED_REQUEST = /\/api\/v1\/saved-items/;
export const CHAT_STREAM_REQUEST = /\/api\/v1\/chat\/stream$/;
export const ANY_API_REQUEST = /\/api\/v1\//;

/** How long a faked session lasts before it has to be refreshed. */
export const SESSION_SECONDS = 3600;
const SUPABASE_PROJECT = new URL(environment.supabaseUrl).hostname.split('.')[0];
/** The localStorage key under which supabase-js keeps the session of this project. */
export const SUPABASE_STORAGE_KEY = `sb-${SUPABASE_PROJECT}-auth-token`;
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

/**
 * Builds the headers that let the app read a reply served in place of the real one.
 *
 * @param baseURL - the address of the app under test
 * @returns CORS headers for the app's origin, credentials included
 */
export const corsHeaders = (baseURL: string) => ({
  'access-control-allow-origin': new URL(baseURL).origin,
  'access-control-allow-credentials': 'true',
});

/**
 * Builds the reply of the chat stream.
 *
 * @param chunks - what the stream delivers, in order; none leaves it empty
 * @returns the content type and body to fulfil the request with
 */
export const eventStream = (...chunks: StreamChunk[]) => ({
  contentType: 'text/event-stream',
  body: chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join(''),
});

/**
 * Builds the reply of the chat stream that delivers a whole answer at once.
 *
 * @param answer - what the model is to have answered
 * @returns the content type and body to fulfil the request with
 */
export const answerStream = (answer: StreamChunk['data']) =>
  eventStream({ type: 'complete', done: true, data: answer });

/** Where a locator looks: the whole page, or a part of it. */
type Scope = Page | Locator;

/** The headings of `scope`, of any level. */
export const headings = (scope: Scope) => scope.getByRole('heading');
/** A heading of `scope` of any level, by the title it shows. */
export const headingNamed = (scope: Scope, name: string) => scope.getByRole('heading', { name });
/** The first-level headings of `scope`, or the one called `name`, in full when `exact`. */
export const pageHeading = (scope: Scope, name?: string, exact?: boolean) =>
  scope.getByRole('heading', { level: 1, name, exact });
/** A second-level heading of `scope`, by the title it shows. */
export const sectionHeading = (scope: Scope, name: string) =>
  scope.getByRole('heading', { level: 2, name });
/** The third-level headings of `scope`, or the one called `name`. */
export const subsectionHeadings = (scope: Scope, name?: string) =>
  scope.getByRole('heading', { level: 3, name });
/** The icons drawn in `scope`. */
export const icons = (scope: Scope) => scope.locator('svg');
/** The buttons of `scope`. */
export const buttons = (scope: Scope) => scope.getByRole('button');
/** The links of `scope`. */
export const links = (scope: Scope) => scope.getByRole('link');
/** A link of `scope`, by what it is called. */
export const linkNamed = (scope: Scope, name: string | RegExp) => scope.getByRole('link', { name });
/** A link of `scope`, by the address it leads to. */
export const linkTo = (scope: Scope, url: string) => scope.locator(`a[href="${url}"]`);
/** The entries of the lists in `scope`. */
export const listItems = (scope: Scope) => scope.getByRole('listitem');
/** The cells of the tables in `scope`. */
export const cells = (scope: Scope) => scope.getByRole('cell');
/** A table of `scope`, by its title. */
export const tableNamed = (scope: Scope, name: string) => scope.getByRole('table', { name });
/** The choices that a list of `scope` offers. */
export const options = (scope: Scope) => scope.getByRole('option');
/** A choice of a list of `scope`, by what it is called. */
export const optionNamed = (scope: Scope, name: string | RegExp) =>
  scope.getByRole('option', { name });
/** A region of `scope`, by its whole name. */
export const namedRegion = (scope: Scope, name: string) =>
  scope.getByRole('region', { name, exact: true });
/** What `scope` reports about its own progress. */
export const statuses = (scope: Scope) => scope.getByRole('status');
/** An error message, anywhere in `scope`. */
export const errorAlert = (scope: Scope) => scope.getByRole('alert');
/** The error that the page in the shell reports about itself. */
export const pageError = (page: Page) => errorAlert(mainContent(page));
/** The blocks in `scope` that stand for what is still on its way. */
export const skeletons = (scope: Scope) => scope.locator('app-skeleton');
/** The button of `scope` that asks again for what failed to load. */
export const tryAgainButton = (scope: Scope) => scope.getByRole('button', { name: 'Riprova' });
/** The "Annulla" of `scope`: the undo of a notice, or the way out of a confirmation. */
export const undoOrCancelButton = (scope: Scope) => scope.getByRole('button', { name: 'Annulla' });

/** The `html` element, which carries the theme's class. */
export const documentRoot = (page: Page) => page.locator('html');
/** The title of the page shown for an address the app does not have. */
export const notFoundHeading = (page: Page) => pageHeading(page, 'Pagina non trovata');
/** The page's main landmark. */
export const mainLandmark = (page: Page) => page.getByRole('main');
/** The shell's content area. */
export const mainContent = (page: Page) => page.locator('#main-content');
/**
 * What the app focuses once a page has loaded: the page itself where it scrolls in its own element,
 * and the content area otherwise. Matches nothing while the focus is elsewhere.
 */
export const focusedContent = (page: Page) =>
  page.locator('#main-content:focus, #main-content > .scroll-pane:focus');
/** What an open overlay keeps out of reach. */
export const inertContent = (page: Page) => page.locator('[inert]');
/** The main navigation, in whichever form the window shows. */
export const mainNavigation = (page: Page) =>
  page.getByRole('navigation', { name: 'Navigazione principale' });
/** The path at the top of a page, back to the pages above it. */
export const breadcrumb = (page: Page) => page.getByRole('navigation', { name: 'Percorso' });
/** A destination of the main navigation. */
export const navigationLink = (page: Page, name: string) => linkNamed(mainNavigation(page), name);
/** One of the three forms of the shell's navigation. */
export const navigationForm = (page: Page, form: 'nav-bar' | 'nav-rail' | 'sidebar') =>
  page.getByTestId(form);
/** The link to the profile, which the rail and the sidebar keep apart from the destinations. */
export const profileLink = (scope: Scope) => linkNamed(scope, 'Profilo');
/** The control of the rail or the sidebar that shares the position, or names it once shared. */
export const positionControl = (scope: Scope) => scope.getByRole('button', { name: /posizione/i });

// By element or bare role, for the screenshot spec: it also runs on the app the look was taken from,
// which named these differently and kept a second, hidden composer.
/** The conversation, whatever it is called. */
export const anyLog = (page: Page) => page.getByRole('log');
/** The text area on screen. */
export const shownTextArea = (page: Page) => page.locator('textarea:visible');
/** The first field that hides what is typed in it. */
export const firstPasswordInput = (page: Page) => page.locator('input[type="password"]').first();

/** The chat's conversation, which holds the welcome screen while it is empty. */
export const log = (page: Page) => page.getByRole('log', { name: 'Messaggi della chat' });
/** The field a question is typed in. */
export const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });
/** The button that sends what the composer holds. */
export const sendButton = (page: Page) => page.getByRole('button', { name: 'Invia messaggio' });
/** The heading of an empty conversation about `region`. */
export const emptyChat = (page: Page, region = HOME_REGION) =>
  pageHeading(log(page), `Scopri ${region}`);
/** The answers of the model in the conversation, oldest first. */
export const chatAnswer = (page: Page) => log(page).locator('app-chat-answer');
/** The bubble of a question asked in the conversation. */
export const userMessage = (page: Page, text: string) =>
  log(page).locator('.user-bubble', { hasText: text });
/** The questions that the latest answer suggests asking next. */
export const followUpQuestions = (page: Page) =>
  log(page).getByRole('group', { name: 'Domande suggerite' });
/** The welcome screen's prompt that asks `SUGGESTED_PROMPT`. */
export const suggestedPrompt = (page: Page) =>
  log(page).getByRole('button', { name: SUGGESTED_PROMPT });
/** The dots shown while an answer is awaited. */
export const typingDots = (page: Page) => log(page).locator('.typing');
/** The mark at the end of an answer that is still arriving. */
export const streamingCursor = (page: Page) => log(page).locator('.cursor');
/** The first source that the faked answer lists. */
export const answerSource = (page: Page) =>
  listItems(log(page)).filter({ hasText: CHAT_ANSWER.sources[0].title });
/** The number that marks the first source the faked answer lists. */
export const sourceNumber = (page: Page) => answerSource(page).locator('.source-number');
/** The link to a web page that the faked answer suggests. */
export const answerLink = (page: Page) => linkNamed(chatAnswer(page), CHAT_ANSWER.links![0].text);
/** The link of the faked answer to its first place on a map. */
export const answerMapLink = (page: Page) =>
  linkNamed(log(page), CHAT_ANSWER.map_links![0].place_name);
/** The picture that the faked answer shows. */
export const answerPicture = (page: Page) =>
  log(page).getByRole('img', { name: CHAT_ANSWER.images![0].alt });
/** The table that the faked answer shows. */
export const answerTable = (page: Page) => tableNamed(log(page), CHAT_ANSWER.tables![0].title);
/** The button of an answer that saves `place`, or every button that saves some place. */
export const saveButton = (page: Page, place?: string) =>
  log(page).getByRole('button', { name: place ? `Salva ${place}` : SAVE_LABEL });
/** The control that empties the conversation; on a phone it is in the top bar. */
export const newChatButton = (scope: Scope) => scope.getByRole('button', { name: 'Nuova chat' });

/**
 * Sends a question from the composer of the open chat, with the Enter key.
 *
 * @param page - a page that shows the composer
 * @param question - what to ask
 */
export async function sendQuestion(page: Page, question = QUESTION): Promise<void> {
  await composer(page).fill(question);
  await composer(page).press('Enter');
}

/**
 * Asks `QUESTION` in the open chat and waits for the faked answer.
 *
 * @param page - a page that shows the chat
 */
export async function askAQuestion(page: Page): Promise<void> {
  await composer(page).fill(QUESTION);
  await sendButton(page).click();
  await expect(answerSource(page)).toBeVisible();
}

/** The title of the saved places page. */
export const savedHeading = (page: Page) => pageHeading(page, 'Salvati');
/** The name of the first faked saved place, on the card that lists it. */
export const firstSavedPlace = (page: Page) => page.getByText(SAVED_ITEMS[0].name);
/** The button of a saved place's card that opens everything about `place`. */
export const detailsButton = (page: Page, place: string) =>
  page.getByRole('button', { name: `Vedi dettagli di ${place}` });
/** The button of `scope` that removes `place` from the saved places. */
export const removeSavedButton = (scope: Scope, place: string) =>
  scope.getByRole('button', { name: `Rimuovi ${place} dai salvati` });
/** The link of `scope` that shows `place` on a map. */
export const mapLink = (scope: Scope, place: string) => linkNamed(scope, `Maps, apri ${place}`);
/** The chips that narrow the saved places to one category. */
export const categoryFilters = (page: Page) =>
  page.getByRole('listbox', { name: 'Filtra per categoria' });
/** The notice at the edge of the window, the undo of a removal included. */
export const notice = (page: Page) => page.locator('.app-toast');
/** The words of a notice; a notice on its way out keeps its own for a moment. */
export const noticeMessage = (page: Page) =>
  page.locator('app-toast-snackbar .mat-mdc-snack-bar-label');

/** The page of one region. */
export const regionPage = (page: Page) => page.locator('app-italiapedia-region');
/** The page of one place. */
export const placePage = (page: Page) => page.locator('app-italiapedia-poi');
/** How many places `scope` says there are. */
export const placesCount = (scope: Scope, count: number) => scope.getByText(`${count} luoghi`);
/** How many categories `scope` says there are. */
export const categoriesCount = (scope: Scope, count: number) =>
  scope.getByText(`${count} categorie`);
/** Any number of places or categories that `scope` states. */
export const anyCount = (scope: Scope) => scope.getByText(/\d+ (luoghi|categorie)/);
/** The name of the home region, as `scope` writes it. */
export const homeRegionName = (scope: Scope) => scope.getByText(HOME_REGION);
/** The name of the other region, as `scope` writes it. */
export const otherRegionName = (scope: Scope) => scope.getByText(OTHER_REGION);
/** The label of `scope` that names a place a restaurant, in those words only when `exact`. */
export const restaurantLabel = (scope: Scope, exact?: boolean) =>
  scope.getByText('Ristorante', { exact });
/** The description of `place`, as `scope` shows it. */
export const descriptionText = (scope: Scope, place: { description?: string | null }) =>
  scope.getByText(place.description!);
/** The address of `place`, as `scope` shows it. */
export const addressText = (scope: Scope, place: { address?: string | null }) =>
  scope.getByText(place.address!);
/** The button of `scope` that takes a place to the chat. */
export const askInChatButton = (scope: Scope) =>
  scope.getByRole('button', { name: 'Apri in chat' });

/** The control that names the region and opens the picker. */
export const regionButton = (scope: Scope) =>
  scope.getByRole('button', { name: /cambia regione/i });
/** The open region picker, a sheet or a dialog depending on the window. */
export const picker = (page: Page) => page.getByRole('dialog', { name: 'Scegli la regione' });
/** Whatever dialog or sheet is open. */
export const openDialog = (page: Page) => page.getByRole('dialog');
/** The container of an open bottom sheet. */
export const bottomSheet = (page: Page) => page.locator(BOTTOM_SHEET_SELECTOR);
/** The container of an open dialog. */
export const dialogContainer = (page: Page) => page.locator('mat-dialog-container');
/** The picker's search field. */
export const regionSearch = (page: Page) =>
  picker(page).getByRole('searchbox', { name: 'Cerca regione' });
/** The regions the picker currently lists. */
export const regionOptions = (page: Page) => options(picker(page));
/** The picker's entry for one region. */
export const regionOption = (page: Page, name: string) => optionNamed(picker(page), name);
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

/** The phone's button that opens the account menu. */
export const accountMenuButton = (page: Page) => page.getByRole('button', { name: 'Menu account' });
/** An open menu, whichever control opened it. */
export const menu = (page: Page) => page.getByRole('menu');
/** The entries of an open menu, or the one called `name`. */
export const menuItem = (page: Page, name?: string) => page.getByRole('menuitem', { name });
/** The control that opens the theme menu; its name states the current choice. */
export const themeControl = (scope: Scope, name: string | RegExp) =>
  scope.getByRole('button', { name });
/** One choice of the open theme menu. */
export const themeChoice = (page: Page, name: string) => page.getByRole('menuitemradio', { name });

/** The only way of signing in that the app offers. */
export const googleButton = (page: Page) => page.getByRole('button', { name: 'Accedi con Google' });
/** A sign-out button of `scope`; on a phone the shell has it in the account menu instead. */
export const signOutButton = (scope: Scope) => scope.getByRole('button', { name: 'Esci' });
/** Reads the session supabase-js has stored, `null` when there is none. */
export const storedSession = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), SUPABASE_STORAGE_KEY);

/** The signed-in user's email address, as `scope` shows it. */
export const accountEmail = (scope: Scope) => scope.getByText(FAKE_USER.email!);
/** The button that starts the deletion of the account. */
export const deleteAccountButton = (page: Page) =>
  mainContent(page).getByRole('button', { name: 'Elimina', exact: true });
/** The dialog that asks to confirm something that cannot be taken back. */
export const confirmation = (page: Page) => page.getByRole('alertdialog');
/** The confirmation's button that deletes the account. */
export const confirmDeletionButton = (page: Page) =>
  confirmation(page).getByRole('button', { name: 'Elimina account' });

/**
 * Starts deleting the account and waits to be asked whether that is meant.
 *
 * @param page - a page that shows the profile
 */
export async function askToDeleteAccount(page: Page): Promise<void> {
  await deleteAccountButton(page).click();
  await expect(confirmation(page)).toBeVisible();
}

/** The email field of the form that asks for a reset link. */
export const emailField = (page: Page) => page.getByLabel('Email');
/** The button that asks for the reset link, also while it is sending and named after that. */
export const sendLinkButton = (page: Page) =>
  page.getByRole('button', { name: new RegExp(`^(Invia il link|${SENDING_LINK_LABEL})$`) });
/** The title of the page that sets a new password. */
export const newPasswordHeading = (page: Page) => pageHeading(page, 'Nuova password');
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
