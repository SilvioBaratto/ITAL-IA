import { expect, test, type Locator, type Page, type Request, type Route } from '@playwright/test';
import type { StreamChunk } from '../src/app/models/chat.model';
import { mockBackend, type RecordedRequest } from './support/mock-backend';
import { CHAT_ANSWER, COMUNI } from './support/mock-data';

const PHONE = 390;
const SMALL_PHONE = 360;
const MEDIUM = 700;
const DESKTOP = 1440;
const HEIGHT = 844;
const MIN_TOUCH_TARGET = 48;
const SCROLL_ROUNDING_PX = 1;
const OK = 200;
const SERVER_ERROR = 500;
const NOT_FOUND = 404;
// `GeolocationPositionError.PERMISSION_DENIED`, which Node does not have.
const PERMISSION_DENIED = 1;
// Long enough for anything that would run or be sent to have done so.
const SETTLE_MS = 500;
const CHAT_STREAM = '**/api/v1/chat/stream';
const SAVED_LIST_URL = /\/api\/v1\/saved-items(\?.*)?$/;
const EXPLORE_PROMPTS = '**/assets/explore/*.json';
const EXTERNAL_SITES = /^https:\/\/(maps\.)?example\.com\//;
const CORS = { 'access-control-allow-origin': '*' };
const QUESTION = 'Quali vini bianchi mi consigli?';
const FIRST_PROMPT = {
  text: 'Top cose da vedere a Trieste',
  fullPrompt: 'Quali sono le migliori attrazioni da visitare a Trieste?',
};
const FALLBACK_ERROR = 'Qualcosa è andato storto. Riprova';
const QUESTION_LIMIT = 2000;
const LIMIT_HINT = `Massimo ${QUESTION_LIMIT} caratteri`;

const [SOURCE] = CHAT_ANSWER.sources;
const [PLACE] = CHAT_ANSWER.map_links;
const [LINK] = CHAT_ANSWER.links;
const [PICTURE] = CHAT_ANSWER.images;
const [TABLE] = CHAT_ANSWER.tables;

test.skip(({ isMobile }) => isMobile, 'Widths are set here: one project is enough');

const content = (page: Page) => page.locator('#main-content');
const log = (page: Page) => page.getByRole('log', { name: 'Messaggi della chat' });
const composer = (page: Page) => page.getByRole('textbox', { name: 'Messaggio' });
const title = (page: Page) => content(page).getByRole('heading', { level: 1 });
const suggestedPrompt = (page: Page) => log(page).getByRole('button', { name: FIRST_PROMPT.text });
const source = (page: Page) => log(page).getByRole('listitem').filter({ hasText: SOURCE.title });
const answerLink = (page: Page, name: string) => log(page).getByRole('link', { name });
const citation = (page: Page, number: number) =>
  log(page).getByRole('button', { name: `Fonte ${number}` });
const followUps = (page: Page) => log(page).getByRole('group', { name: 'Domande suggerite' });
const userMessage = (page: Page, text: string) =>
  log(page).locator('.user-bubble', { hasText: text });
const failure = (page: Page) => log(page).getByRole('alert');
const retryButton = (page: Page) =>
  log(page).getByRole('button', { name: 'Riprova ad inviare il messaggio' });
const typingDots = (page: Page) => log(page).locator('.typing');
const streamingCursor = (page: Page) => log(page).locator('.cursor');
const announcement = (page: Page) => content(page).locator('[role="status"][aria-atomic="true"]');
const saveButton = (page: Page, name: string) =>
  log(page).getByRole('button', { name: `Salva ${name} nei preferiti` });
const removeButton = (page: Page, name: string) =>
  log(page).getByRole('button', { name: `Rimuovi ${name} dai preferiti` });
const noticeMessage = (page: Page) => page.locator('app-toast-snackbar .mat-mdc-snack-bar-label');
const undoButton = (page: Page) => page.getByRole('button', { name: 'Annulla' });
const locationButton = (page: Page) =>
  content(page).getByRole('button', { name: 'Usa la mia posizione' });
const limitRegion = (page: Page) => content(page).locator('app-chat-input [aria-live="polite"]');
const anyBookmarkButton = (page: Page) => log(page).getByRole('button', { name: /preferiti/ });

async function openChat(page: Page, width = DESKTOP): Promise<{ requests: RecordedRequest[] }> {
  const backend = await mockBackend(page);
  await page.setViewportSize({ width, height: HEIGHT });
  await page.goto('/');
  // The shell moves focus to the page shortly after it loads, which would undo an earlier focus.
  await expect(content(page)).toBeFocused();
  // An answer that arrives before the prompts do gets no follow-up suggestions.
  await expect(suggestedPrompt(page)).toBeVisible();
  return backend;
}

async function send(page: Page, question = QUESTION): Promise<void> {
  await composer(page).fill(question);
  await composer(page).press('Enter');
}

async function ask(page: Page): Promise<void> {
  await send(page);
  await expect(source(page)).toBeVisible();
}

const events = (...chunks: StreamChunk[]) => ({
  status: OK,
  contentType: 'text/event-stream',
  headers: CORS,
  body: chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join(''),
});

const streamReply = (data: StreamChunk['data']) => events({ type: 'complete', done: true, data });

async function answerWith(page: Page, data: StreamChunk['data']): Promise<void> {
  await page.route(CHAT_STREAM, (route) => route.fulfill(streamReply(data)));
}

/** Keeps every question unanswered until `release` is called. */
async function holdAnswers(page: Page) {
  const held: Route[] = [];
  await page.route(CHAT_STREAM, (route) => void held.push(route));
  return {
    release: () => Promise.all(held.map((route) => route.fulfill(streamReply(CHAT_ANSWER)))),
  };
}

const chatRequest = (request: Request) =>
  request.url().endsWith('/chat/stream') && request.method() === 'POST';

const sentToSaved = (requests: RecordedRequest[], method: string) =>
  requests.filter((request) => request.method === method && request.path.startsWith('saved-items'));

const injected = (page: Page) => page.evaluate(() => Reflect.get(window, 'injected'));

test('Enter on a citation highlights its source for a moment', async ({ page }) => {
  await openChat(page);
  await ask(page);

  await citation(page, 1).focus();
  await page.keyboard.press('Enter');

  await expect(source(page)).toHaveClass(/citation-target-active/);
  await expect(source(page)).not.toHaveClass(/citation-target-active/);
});

test('a citation without a source does nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Angular catches what a listener throws and only logs it.
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await openChat(page);
  await answerWith(page, { ...CHAT_ANSWER, text: 'Vedi [7].' });
  await ask(page);

  await citation(page, 7).click();

  await expect(log(page).locator('.citation-target-active')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('an answer cannot run code or post a form', async ({ page }) => {
  await openChat(page);
  await answerWith(page, {
    ...CHAT_ANSWER,
    text: [
      '<img src="x" onerror="window.injected = 1">',
      '<script>window.injected = 2</script>',
      '<iframe srcdoc="<script>parent.injected = 3</script>"></iframe>',
      '<form action="https://example.com/steal"><input name="password"></form>',
      '[clicca](javascript:window.injected=4)',
    ].join('\n\n'),
  });
  await ask(page);

  await log(page).getByText('clicca').click();
  await page.waitForTimeout(SETTLE_MS);

  expect(await injected(page)).toBeUndefined();
  await expect(log(page).locator('form, input, iframe, script')).toHaveCount(0);
});

test('no link, picture or table cell of an answer can run code', async ({ page }) => {
  const markup = '<img src="x" onerror="window.injected = 9">';
  const hostileLink = { text: 'Collegamento ostile', url: 'javascript:window.injected=1' };
  await openChat(page);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(
      events(
        { type: 'partial', done: false, data: { links: [hostileLink] } },
        {
          type: 'complete',
          done: true,
          data: {
            text: 'Ecco',
            images: [{ url: PICTURE.url, alt: markup }],
            map_links: [{ place_name: markup, address: markup, maps_url: PLACE.maps_url }],
            tables: [{ title: markup, headers: [markup], rows: [[markup]] }],
            sources: [{ title: markup, url: SOURCE.url }],
          },
        },
      ),
    ),
  );

  await send(page);
  await expect(log(page).getByRole('cell')).toHaveText(markup);
  await page.waitForTimeout(SETTLE_MS);

  expect(await injected(page)).toBeUndefined();
  await expect(log(page).locator('img[src="x"]')).toHaveCount(0);
  await expect(answerLink(page, hostileLink.text)).toHaveCount(0);
});

test('a failed answer is reported in Italian and can be asked again', async ({ page }) => {
  await openChat(page);
  let attempts = 0;
  await page.route(CHAT_STREAM, (route) =>
    ++attempts === 1
      ? route.fulfill({ status: SERVER_ERROR, headers: CORS })
      : route.fulfill(streamReply(CHAT_ANSWER)),
  );
  await send(page);

  await expect(failure(page)).toContainText(FALLBACK_ERROR);
  await expect(failure(page)).not.toContainText('500');
  await retryButton(page).click();

  await expect(source(page)).toBeVisible();
  await expect(failure(page)).toHaveCount(0);
  await expect(userMessage(page, QUESTION)).toHaveCount(1);
  expect(attempts).toBe(2);
});

test('the text of a server error never reaches the page', async ({ page }) => {
  const serverText = 'Error generating response';
  await openChat(page);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(events({ type: 'error', done: true, data: { text: serverText } })),
  );

  await send(page);

  await expect(failure(page)).toContainText(FALLBACK_ERROR);
  await expect(failure(page)).not.toContainText(serverText);
});

test('an answer whose stream ends early is finished all the same', async ({ page }) => {
  await openChat(page);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(events({ type: 'partial', done: false, data: CHAT_ANSWER })),
  );

  await send(page);

  await expect(source(page)).toBeVisible();
  await expect(streamingCursor(page)).toHaveCount(0);
  await expect(announcement(page)).toContainText("Risposta dell'assistente:");
});

test('a stream with nothing in it is a failure that can be retried', async ({ page }) => {
  await openChat(page);
  await page.route(CHAT_STREAM, (route) => route.fulfill(events()));

  await send(page);

  await expect(failure(page)).toContainText('Nessuna risposta dal server');
  await expect(retryButton(page)).toBeEnabled();
  await expect(typingDots(page)).toHaveCount(0);
});

test('what is being typed stays through a suggested question and a retry', async ({ page }) => {
  const draft = 'Una domanda che sto scrivendo';
  await openChat(page);
  await page.route(CHAT_STREAM, (route) => route.fulfill({ status: SERVER_ERROR, headers: CORS }));
  await composer(page).fill(draft);

  await suggestedPrompt(page).click();

  await expect(failure(page)).toBeVisible();
  await expect(composer(page)).toHaveValue(draft);
  const retried = page.waitForRequest(chatRequest);
  await retryButton(page).click();
  await retried;
  await expect(composer(page)).toHaveValue(draft);
});

// The bubble keeps white space, so any that the template put around the text would show.
test('a question is shown as it was written, with no space around it', async ({ page }) => {
  await openChat(page);

  await ask(page);

  expect(await userMessage(page, QUESTION).textContent()).toBe(QUESTION);
});

test('the page has one heading: the region while empty, then the chat', async ({ page }) => {
  await openChat(page);
  await expect(title(page)).toHaveText('Scopri Friuli Venezia Giulia');

  await ask(page);

  await expect(title(page)).toHaveText('Chat');
});

test('a suggested question is sent at once, in Italian', async ({ page }) => {
  await openChat(page);
  const sent = page.waitForRequest(chatRequest);

  await suggestedPrompt(page).click();

  expect((await sent).postDataJSON().user_question).toBe(FIRST_PROMPT.fullPrompt);
  const declaredLanguage = await userMessage(page, FIRST_PROMPT.fullPrompt).evaluate((element) =>
    element.closest('[lang]')?.getAttribute('lang'),
  );
  expect(declaredLanguage).toBe('it');
  await expect(composer(page)).toHaveValue('');
});

test('only the latest answer offers follow-up questions, which are sent at once', async ({
  page,
}) => {
  await openChat(page);
  await ask(page);
  const suggestion = followUps(page).getByRole('button').first();
  const question = (await suggestion.innerText()).trim();

  await suggestion.click();

  await expect(userMessage(page, question)).toBeVisible();
  await expect(source(page)).toHaveCount(2);
  await expect(followUps(page)).toHaveCount(1);
});

test('suggested questions that fail to load can be asked for again', async ({ page }) => {
  await page.route(EXPLORE_PROMPTS, (route) => route.fulfill({ status: NOT_FOUND }));
  await mockBackend(page);
  await page.goto('/');
  await expect(log(page).getByRole('alert')).toContainText('Impossibile caricare i suggerimenti');
  await page.unroute(EXPLORE_PROMPTS);

  await log(page).getByRole('button', { name: 'Riprova' }).click();

  await expect(suggestedPrompt(page)).toBeVisible();
});

test('waiting for an answer is shown and announced, and no second question fits', async ({
  page,
}) => {
  await openChat(page);
  const answers = await holdAnswers(page);

  await send(page);

  await expect(typingDots(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(announcement(page)).toHaveText('Generazione risposta in corso...');
  await expect(composer(page)).toBeDisabled();
  await answers.release();
  await expect(announcement(page)).toContainText("Risposta dell'assistente: Il Friuli");
  await expect(typingDots(page)).toHaveCount(0);
});

test('a new chat drops the answer on its way', async ({ page }) => {
  await openChat(page);
  await holdAnswers(page);
  await send(page);
  await expect(typingDots(page)).toBeVisible();
  const aborted = page.waitForEvent('requestfailed', chatRequest);

  await page.getByRole('button', { name: 'Nuova chat' }).click();

  await aborted;
  await expect(title(page)).toHaveText('Scopri Friuli Venezia Giulia');
  await expect(composer(page)).toBeEnabled();
});

test('the conversation follows the newest message', async ({ page }) => {
  const belowTheFold = () =>
    log(page).evaluate((list) => list.scrollHeight - list.scrollTop - list.clientHeight);
  await openChat(page, PHONE);
  // A picture grows the list when it arrives, after the list has already been scrolled.
  await answerWith(page, { ...CHAT_ANSWER, images: [] });
  await ask(page);
  await log(page).evaluate((list) => (list.scrollTop = 0));

  await send(page, 'Ancora uno?');

  await expect(source(page)).toHaveCount(2);
  await expect.poll(belowTheFold).toBeLessThanOrEqual(SCROLL_ROUNDING_PX);
});

test('pictures, links, places and tables of an answer are shown', async ({ page }) => {
  await openChat(page);

  await ask(page);

  await expect(log(page).getByRole('img', { name: PICTURE.alt })).toBeVisible();
  await expect(answerLink(page, LINK.text)).toHaveAttribute('href', LINK.url);
  await expect(answerLink(page, PLACE.place_name)).toHaveAttribute('href', PLACE.maps_url);
  const table = log(page).getByRole('table', { name: TABLE.title });
  await expect(table.locator('th[scope="col"]')).toHaveText(TABLE.headers);
  await expect(table.getByRole('cell')).toHaveText(TABLE.rows.flat());
});

test('a picture that cannot be loaded is left out, but not its caption', async ({ page }) => {
  const url = 'https://example.com/missing.webp';
  await page.route(url, (route) => route.fulfill({ status: NOT_FOUND }));
  await openChat(page);
  await answerWith(page, { ...CHAT_ANSWER, images: [{ url, alt: PICTURE.alt }] });

  await ask(page);

  await expect(log(page).getByRole('img', { name: PICTURE.alt })).toHaveCount(0);
  await expect(log(page).locator(`a[href="${url}"]`)).toHaveCount(0);
  await expect(saveButton(page, PICTURE.alt)).toBeVisible();
});

test('a bookmark is saved, said and undone', async ({ page }) => {
  const { requests } = await openChat(page);
  await ask(page);
  const posted = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/saved-items'),
  );

  await saveButton(page, PLACE.place_name).click();

  expect((await posted).postDataJSON()).toMatchObject({
    name: PLACE.place_name,
    category: 'WINE',
    mapsUrl: PLACE.maps_url,
  });
  await expect(removeButton(page, PLACE.place_name)).toHaveAttribute('aria-pressed', 'true');
  await expect(noticeMessage(page)).toHaveText('Salvato nei preferiti');
  await undoButton(page).click();
  await expect(saveButton(page, PLACE.place_name)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => sentToSaved(requests, 'DELETE')).toHaveLength(1);
});

test('"Annulla" still works once the chat has been left', async ({ page }) => {
  const { requests } = await openChat(page);
  await ask(page);
  const saved = page.waitForResponse((response) => response.request().method() === 'POST');
  await saveButton(page, PLACE.place_name).click();
  await saved;
  await page.getByRole('link', { name: 'Salvati' }).click();
  await expect(page).toHaveURL('/saved');

  await undoButton(page).click();

  await expect.poll(() => sentToSaved(requests, 'DELETE')).toHaveLength(1);
});

test('a bookmark that cannot be saved is said in Italian and left unpressed', async ({ page }) => {
  await openChat(page);
  await ask(page);
  await page.route(SAVED_LIST_URL, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: SERVER_ERROR, headers: CORS })
      : route.fallback(),
  );

  await saveButton(page, LINK.text).click();

  // The notice it replaces is still on the page while it leaves.
  await expect(noticeMessage(page).last()).toHaveText(`Impossibile salvare "${LINK.text}"`);
  await expect(saveButton(page, LINK.text)).toHaveAttribute('aria-pressed', 'false');
  await expect(undoButton(page)).toHaveCount(0);
});

test('links of an answer open in a new tab', async ({ page, context }) => {
  await context.route(EXTERNAL_SITES, (route) => route.fulfill({ body: 'esterno' }));
  await openChat(page);
  await ask(page);
  const opened = context.waitForEvent('page');

  await answerLink(page, SOURCE.title).click();

  await expect(await opened).toHaveURL(SOURCE.url);
});

test('the chips above the composer show from 600px', async ({ page }) => {
  await openChat(page, PHONE);
  await expect(locationButton(page)).toBeHidden();

  await page.setViewportSize({ width: MEDIUM, height: HEIGHT });

  await expect(locationButton(page)).toBeVisible();
});

test('a shared position names the comune and goes with the question', async ({ page, context }) => {
  const [{ name, latitude, longitude }] = COMUNI;
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude, longitude });
  await openChat(page);

  await locationButton(page).click();

  await expect(content(page).getByText(name, { exact: true })).toBeVisible();
  await expect(locationButton(page)).toHaveCount(0);
  const sent = page.waitForRequest(chatRequest);
  await send(page);
  expect((await sent).postDataJSON()).toMatchObject({
    comune_name: name,
    user_location: { latitude, longitude },
  });
});

test('a refused position takes the offer away', async ({ page }) => {
  await page.addInitScript((code) => {
    navigator.geolocation.getCurrentPosition = (_, onError) =>
      onError?.({ code } as GeolocationPositionError);
  }, PERMISSION_DENIED);
  await openChat(page);

  await locationButton(page).click();

  await expect(locationButton(page)).toHaveCount(0);
});

test('a region without a knowledge base says so', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('italia-region', 'toscana'));
  await mockBackend(page);
  await page.goto('/');

  await expect(log(page).getByRole('status').filter({ hasText: 'knowledge base' })).toContainText(
    'La knowledge base per Toscana è in preparazione',
  );
  await expect(content(page).getByText('Knowledge base in arrivo')).toBeVisible();
});

// A Material button can be drawn smaller than the area that takes the press. Rounded, because
// layout can report a 48px box as a fraction under it.
const touchTargetHeight = async (control: Locator) => {
  const target = control.locator('.mat-mdc-button-touch-target');
  const bounds = await ((await target.count()) ? target : control).boundingBox();
  return Math.round(bounds!.height);
};

test('what can be pressed in the chat is big enough to touch', async ({ page }) => {
  await openChat(page, PHONE);
  expect(await touchTargetHeight(suggestedPrompt(page))).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  await ask(page);

  const controls = [
    saveButton(page, PLACE.place_name),
    saveButton(page, LINK.text),
    answerLink(page, LINK.text),
    answerLink(page, PLACE.place_name),
    answerLink(page, SOURCE.title),
    followUps(page).getByRole('button').first(),
  ];

  for (const control of controls) {
    expect(await touchTargetHeight(control)).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  }
});

test('all that is in the field is sent, even when Enter beats the next render', async ({
  page,
}) => {
  await openChat(page);

  // In one task, so that nothing can be rendered between the typing and the key.
  await composer(page).evaluate((field: HTMLTextAreaElement, question) => {
    field.value = question;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }, QUESTION);

  await expect(userMessage(page, QUESTION)).toBeVisible();
  await expect(composer(page)).toHaveValue('');
});

test('the composer stops at the longest question the API takes, and says so', async ({ page }) => {
  await openChat(page, PHONE);
  const almostFull = 'a'.repeat(QUESTION_LIMIT - 1);
  await composer(page).fill(almostFull);
  // Already there with nothing in it: a live region that arrives with its words may not be read.
  await expect(limitRegion(page)).toBeAttached();
  await expect(limitRegion(page)).toHaveText('');

  await composer(page).pressSequentially('bc');

  await expect(composer(page)).toHaveValue(`${almostFull}b`);
  await expect(limitRegion(page)).toHaveText(LIMIT_HINT);
  await expect(limitRegion(page)).toBeInViewport();
  await expect(composer(page)).toHaveAccessibleDescription(LIMIT_HINT);

  await composer(page).press('Backspace');

  await expect(limitRegion(page)).toHaveText('');
  await expect(composer(page)).toHaveAccessibleDescription('');
});

test('nothing without a name is offered as a bookmark', async ({ page }) => {
  await openChat(page);
  await answerWith(page, {
    text: 'Ecco',
    links: [{ text: '', url: LINK.url }],
    map_links: [{ place_name: '', address: PLACE.address, maps_url: PLACE.maps_url }],
  });

  await send(page);

  await expect(answerLink(page, PLACE.address)).toBeVisible();
  await expect(log(page).locator(`a[href="${LINK.url}"]`)).toBeVisible();
  await expect(anyBookmarkButton(page)).toHaveCount(0);
});

test('long names and wide tables never widen a small phone', async ({ page }) => {
  const long = 'Azienda Agricola San Giovanni al Natisone e Manzano di Sopra';
  await openChat(page, SMALL_PHONE);
  await answerWith(page, {
    ...CHAT_ANSWER,
    text: `${long} https://example.com/${'a'.repeat(80)}`,
    links: [{ text: long, url: LINK.url }],
    map_links: [{ place_name: long, address: long, maps_url: PLACE.maps_url }],
    images: [{ url: PICTURE.url, alt: long }],
    tables: [{ title: long, headers: [long, long], rows: [[long, long]] }],
    sources: [{ title: long, url: SOURCE.url }],
  });
  await send(page);
  await expect(removeButton(page, long).or(saveButton(page, long)).first()).toBeVisible();

  const overflow = await log(page).evaluate((element) => element.scrollWidth - element.clientWidth);

  expect(overflow).toBeLessThanOrEqual(0);
});
