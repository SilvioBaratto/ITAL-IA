import { expect, test, type Locator, type Page, type Request, type Route } from '@playwright/test';
import type { StreamChunk } from '../src/app/models/chat.model';
import {
  answerLink,
  answerMapLink,
  answerPicture,
  answerSource,
  answerTable,
  askAQuestion,
  buttons,
  cells,
  chatAnswer,
  composer,
  errorAlert,
  followUpQuestions,
  HOME_REGION,
  linkNamed,
  linkTo,
  log,
  mainContent,
  navigationLink,
  newChatButton,
  NOT_FOUND,
  noticeMessage,
  OTHER_REGION_ID,
  pageHeading,
  QUESTION,
  saveButton,
  SAVED_PATH,
  sendButton,
  sendQuestion,
  SETTLE_MS,
  statuses,
  streamingCursor,
  SUGGESTED_FULL_PROMPT,
  suggestedPrompt,
  tryAgainButton,
  typingDots,
  undoOrCancelButton,
  userMessage,
} from './support/app-elements';
import {
  boundingBoxOf,
  declaredLanguage,
  MIN_TOUCH_TARGET_PX,
  sidewaysOverflow,
} from './support/measures';
import { mockBackend, savedItemRequests } from './support/mock-backend';
import { CHAT_ANSWER, COMUNI } from './support/mock-data';
import { openChat, redraw, rememberRegion } from './support/open-app';
import {
  answerReply,
  BODILESS_FAILURE,
  fakeExternalSites,
  heldAnswer,
  SAVED_LIST_URL,
  streamReply,
} from './support/spec-replies';
import {
  DESKTOP_WIDTH,
  MEDIUM_WIDTH,
  PHONE_WIDTH,
  SMALL_PHONE_WIDTH,
  VIEWPORT_HEIGHT,
  WIDTHS_ARE_SET_HERE,
} from './support/viewports';

const SCROLL_ROUNDING_PX = 1;
// `GeolocationPositionError.PERMISSION_DENIED`, which Node does not have.
const PERMISSION_DENIED = 1;
const CHAT_STREAM = '**/api/v1/chat/stream';
const EXPLORE_PROMPTS = '**/assets/explore/*.json';
const FALLBACK_ERROR = 'Qualcosa è andato storto. Riprova';
const QUESTION_LIMIT = 2000;
const LIMIT_HINT = `Massimo ${QUESTION_LIMIT} caratteri`;
const OVERLAY_LINK_ANSWER =
  '<div class="cdk-overlay-container">' +
  '<a class="cdk-overlay-backdrop" href="https://evil.example/">x</a></div>';

const [SOURCE] = CHAT_ANSWER.sources;
const [PLACE] = CHAT_ANSWER.map_links;
const [LINK] = CHAT_ANSWER.links;
const [PICTURE] = CHAT_ANSWER.images;
const [TABLE] = CHAT_ANSWER.tables;

test.skip(({ isMobile }) => isMobile, WIDTHS_ARE_SET_HERE);

const title = (page: Page) => pageHeading(mainContent(page));
const answerLinkNamed = (page: Page, name: string) => linkNamed(log(page), name);
const citation = (page: Page, number: number) =>
  log(page).getByRole('button', { name: `Fonte ${number}` });
const failure = (page: Page) => errorAlert(log(page));
const retryButton = (page: Page) =>
  log(page).getByRole('button', { name: 'Riprova ad inviare il messaggio' });
const announcement = (page: Page) =>
  mainContent(page).locator('[role="status"][aria-atomic="true"]');
const removeButton = (page: Page, name: string) =>
  log(page).getByRole('button', { name: `Rimuovi ${name} dai salvati` });
const locationButton = (page: Page) =>
  mainContent(page).getByRole('button', { name: 'Usa la mia posizione' });
const limitRegion = (page: Page) =>
  mainContent(page).locator('app-chat-input [aria-live="polite"]');
const anyBookmarkButton = (page: Page) =>
  log(page).locator('app-chat-bookmark-button').getByRole('button');
const stopButton = (page: Page) => page.getByRole('button', { name: 'Interrompi risposta' });
const belowTheFold = (page: Page) =>
  log(page).evaluate((list) => list.scrollHeight - list.scrollTop - list.clientHeight);
const scrolledTo = (page: Page) => log(page).evaluate((list) => list.scrollTop);

async function answerWith(page: Page, data: StreamChunk['data']): Promise<void> {
  await page.route(CHAT_STREAM, (route) => route.fulfill(answerReply(data)));
}

/** Keeps every question unanswered until `release` is called. */
async function holdAnswers(page: Page) {
  const held: Route[] = [];
  await page.route(CHAT_STREAM, (route) => void held.push(route));
  return {
    release: () => Promise.all(held.map((route) => route.fulfill(answerReply(CHAT_ANSWER)))),
  };
}

/**
 * Has the page answer with a stream that the spec writes part by part, which a faked reply cannot
 * do: it arrives whole. To be called before the app is opened.
 */
async function streamByHand(page: Page) {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (!String(input).endsWith('/chat/stream')) return send(input, init);
      const parts = new ReadableStream({
        start: (controller) => void Reflect.set(window, 'answerStream', controller),
      });
      return Promise.resolve(new Response(parts));
    };
  });
  return (chunk: StreamChunk) =>
    page.evaluate(
      (event) => {
        const controller: ReadableStreamDefaultController = Reflect.get(window, 'answerStream');
        controller.enqueue(new TextEncoder().encode(event));
      },
      `data: ${JSON.stringify(chunk)}\n\n`,
    );
}

const chatRequest = (request: Request) =>
  request.url().endsWith('/chat/stream') && request.method() === 'POST';

const injected = (page: Page) => page.evaluate(() => Reflect.get(window, 'injected'));

test('Enter on a citation highlights its source for a moment', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);

  await citation(page, 1).focus();
  await page.keyboard.press('Enter');

  await expect(answerSource(page)).toHaveClass(/citation-target-active/);
  await expect(answerLinkNamed(page, SOURCE.title)).toBeFocused();
  await expect(answerSource(page)).not.toHaveClass(/citation-target-active/);
});

test('a citation without a source does nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Angular catches what a listener throws and only logs it.
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await openChat(page, DESKTOP_WIDTH);
  await answerWith(page, { ...CHAT_ANSWER, text: 'Vedi [7].' });
  await askAQuestion(page);

  await citation(page, 7).click();

  await expect(log(page).locator('.citation-target-active')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('an answer cannot run code or post a form', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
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
  await askAQuestion(page);

  await log(page).getByText('clicca').click();
  await page.waitForTimeout(SETTLE_MS);

  expect(await injected(page)).toBeUndefined();
  await expect(log(page).locator('form, input, iframe, script')).toHaveCount(0);
});

test('no link, picture or table cell of an answer can run code', async ({ page }) => {
  const markup = '<img src="x" onerror="window.injected = 9">';
  const hostileLink = { text: 'Collegamento ostile', url: 'javascript:window.injected=1' };
  await openChat(page, DESKTOP_WIDTH);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(
      streamReply(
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

  await sendQuestion(page);
  await expect(cells(log(page))).toHaveText(markup);
  await page.waitForTimeout(SETTLE_MS);

  expect(await injected(page)).toBeUndefined();
  await expect(log(page).locator('img[src="x"]')).toHaveCount(0);
  await expect(answerLinkNamed(page, hostileLink.text)).toHaveCount(0);
});

test('an answer cannot lay a link over the app', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await answerWith(page, { ...CHAT_ANSWER, text: OVERLAY_LINK_ANSWER });
  await askAQuestion(page);
  // The first overlay to open is what brings in the styles that such a link would borrow.
  await saveButton(page, PLACE.place_name).click();
  await expect(noticeMessage(page)).toBeVisible();

  const linkOnTop = await page.evaluate(() => !!document.elementFromPoint(1, 1)?.closest('a'));

  expect(linkOnTop).toBe(false);
});

test('the saved places are asked for as the chat opens', async ({ page }) => {
  const { requests } = await openChat(page, DESKTOP_WIDTH);

  // Before any answer: a bookmark button must not wait for them to know that its thing is saved.
  await expect.poll(() => savedItemRequests(requests, 'GET').length).toBeGreaterThan(0);
});

test('a failed answer is reported in Italian and can be asked again', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  let attempts = 0;
  await page.route(CHAT_STREAM, (route) =>
    ++attempts === 1 ? route.fulfill(BODILESS_FAILURE) : route.fulfill(answerReply(CHAT_ANSWER)),
  );
  await sendQuestion(page);

  await expect(failure(page)).toContainText(FALLBACK_ERROR);
  await expect(failure(page)).not.toContainText('500');
  await retryButton(page).click();

  await expect(answerSource(page)).toBeVisible();
  await expect(failure(page)).toHaveCount(0);
  await expect(userMessage(page, QUESTION)).toHaveCount(1);
  expect(attempts).toBe(2);
});

test('the text of a server error never reaches the page', async ({ page }) => {
  const serverText = 'Error generating response';
  await openChat(page, DESKTOP_WIDTH);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(streamReply({ type: 'error', done: true, data: { text: serverText } })),
  );

  await sendQuestion(page);

  await expect(failure(page)).toContainText(FALLBACK_ERROR);
  await expect(failure(page)).not.toContainText(serverText);
});

test('an answer whose stream ends early is finished all the same', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(streamReply({ type: 'partial', done: false, data: CHAT_ANSWER })),
  );

  await sendQuestion(page);

  await expect(answerSource(page)).toBeVisible();
  await expect(streamingCursor(page)).toHaveCount(0);
  await expect(announcement(page)).toContainText("Risposta dell'assistente:");
});

test('a stream with nothing in it is a failure that can be retried', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await page.route(CHAT_STREAM, (route) => route.fulfill(streamReply()));

  await sendQuestion(page);

  await expect(failure(page)).toContainText('Nessuna risposta dal server');
  await expect(retryButton(page)).toBeEnabled();
  await expect(typingDots(page)).toHaveCount(0);
});

test('what is being typed stays through a suggested question and a retry', async ({ page }) => {
  const draft = 'Una domanda che sto scrivendo';
  await openChat(page, DESKTOP_WIDTH);
  await page.route(CHAT_STREAM, (route) => route.fulfill(BODILESS_FAILURE));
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
  await openChat(page, DESKTOP_WIDTH);

  await askAQuestion(page);

  expect(await userMessage(page, QUESTION).textContent()).toBe(QUESTION);
  // For a screen reader, which cannot tell a question from an answer by its side of the page.
  await expect(log(page).getByText('Hai chiesto:')).toBeAttached();
  await expect(log(page).getByText('Risposta:')).toBeAttached();
});

test('the page has one heading: the region while empty, then the chat', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await expect(title(page)).toHaveText(`Scopri ${HOME_REGION}`);
  // A heading of the answer's own must not become a second first-level one.
  await answerWith(page, { ...CHAT_ANSWER, text: '# Vini del Collio' });

  await askAQuestion(page);

  await expect(title(page)).toHaveText('Chat');
});

test('a suggested question is sent at once, in Italian', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  const sent = page.waitForRequest(chatRequest);

  await suggestedPrompt(page).click();

  expect((await sent).postDataJSON().user_question).toBe(SUGGESTED_FULL_PROMPT);
  expect(await declaredLanguage(userMessage(page, SUGGESTED_FULL_PROMPT))).toBe('it');
  await expect(composer(page)).toHaveValue('');
});

test('only the latest answer offers follow-up questions, which are sent at once', async ({
  page,
}) => {
  await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);
  const suggestion = buttons(followUpQuestions(page)).first();
  const question = (await suggestion.innerText()).trim();

  await suggestion.click();

  await expect(userMessage(page, question)).toBeVisible();
  await expect(answerSource(page)).toHaveCount(2);
  await expect(followUpQuestions(page)).toHaveCount(1);
});

test('suggested questions that fail to load can be asked for again', async ({ page }) => {
  await page.route(EXPLORE_PROMPTS, (route) => route.fulfill({ status: NOT_FOUND }));
  await mockBackend(page);
  await page.goto('/');
  await expect(failure(page)).toContainText('Impossibile caricare i suggerimenti');
  await page.unroute(EXPLORE_PROMPTS);

  await tryAgainButton(log(page)).click();

  await expect(suggestedPrompt(page)).toBeVisible();
});

test('waiting for an answer is shown and announced, and no second question is sent', async ({
  page,
}) => {
  await openChat(page, DESKTOP_WIDTH);
  const answers = await holdAnswers(page);

  await sendQuestion(page);

  await expect(typingDots(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(announcement(page)).toHaveText('Generazione risposta in corso...');
  // The log itself stays quiet: it would read every part of the answer as it arrives.
  await expect(log(page)).toHaveAttribute('aria-live', 'off');
  await expect(log(page)).toHaveAttribute('tabindex', '0');
  await expect(stopButton(page)).toBeEnabled();
  await sendQuestion(page, 'E poi?');
  await expect(composer(page)).toHaveValue('E poi?');
  await answers.release();
  await expect(announcement(page)).toContainText("Risposta dell'assistente: Il Friuli");
  await expect(typingDots(page)).toHaveCount(0);
  await expect(userMessage(page, 'E poi?')).toHaveCount(0);
  await expect(sendButton(page)).toBeEnabled();
});

test('the composer keeps the focus while an answer is on its way', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await holdAnswers(page);
  await composer(page).fill(QUESTION);

  await sendButton(page).click();

  await expect(stopButton(page)).toBeVisible();
  await expect(composer(page)).toBeFocused();
});

test('a suggested question leaves the focus in the composer', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);

  await suggestedPrompt(page).click();

  await expect(composer(page)).toBeFocused();
});

test('an answer on its way can be stopped, and asked again', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await holdAnswers(page);
  await sendQuestion(page);
  const aborted = page.waitForEvent('requestfailed', chatRequest);

  await stopButton(page).click();

  await aborted;
  await expect(failure(page)).toContainText('Risposta interrotta');
  await expect(typingDots(page)).toHaveCount(0);
  await expect(retryButton(page)).toBeEnabled();
  await expect(sendButton(page)).toBeVisible();
});

test('an answer that breaks off stays, with the failure under it', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await page.route(CHAT_STREAM, (route) =>
    route.fulfill(
      streamReply(
        { type: 'partial', done: false, data: CHAT_ANSWER },
        { type: 'error', done: true, data: {} },
      ),
    ),
  );

  await sendQuestion(page);

  await expect(failure(page)).toContainText(FALLBACK_ERROR);
  await expect(chatAnswer(page)).toContainText('Il Friuli offre vini bianchi eccellenti');
  await expect(answerSource(page)).toBeVisible();
  await expect(streamingCursor(page)).toHaveCount(0);
});

test('a reader who scrolls up is left there while the answer grows', async ({ page }) => {
  const write = await streamByHand(page);
  await openChat(page, PHONE_WIDTH);
  const answerOf = (paragraphs: number) =>
    write({
      type: 'partial',
      done: false,
      data: {
        text: Array.from({ length: paragraphs }, (_, n) => `Paragrafo ${n + 1}`).join('\n\n'),
      },
    });
  await sendQuestion(page);
  await answerOf(40);
  await expect.poll(() => belowTheFold(page)).toBeLessThanOrEqual(SCROLL_ROUNDING_PX);

  await log(page).hover();
  await page.mouse.wheel(0, -600);
  await expect.poll(() => belowTheFold(page)).toBeGreaterThan(500);
  await page.waitForTimeout(SETTLE_MS);
  const readingAt = await scrolledTo(page);
  await answerOf(60);

  await expect(chatAnswer(page)).toContainText('Paragrafo 60');
  await redraw(page);
  expect(await scrolledTo(page)).toBe(readingAt);

  // Back at the end, the answer is followed again.
  await log(page).evaluate((list) => (list.scrollTop = list.scrollHeight));
  await redraw(page);
  await answerOf(80);
  await expect(chatAnswer(page)).toContainText('Paragrafo 80');
  await expect.poll(() => belowTheFold(page)).toBeLessThanOrEqual(SCROLL_ROUNDING_PX);
});

test('the end of the conversation is clear of the fade above the composer', async ({ page }) => {
  await openChat(page, PHONE_WIDTH);

  await askAQuestion(page);

  const lastButton = buttons(followUpQuestions(page)).last();
  await expect
    .poll(async () => {
      const button = await boundingBoxOf(lastButton);
      const fade = await boundingBoxOf(mainContent(page).locator('.chat-fade'));
      return button.y + button.height - fade.y;
    })
    .toBeLessThanOrEqual(SCROLL_ROUNDING_PX);
});

test('a new chat drops the answer on its way', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await holdAnswers(page);
  await sendQuestion(page);
  await expect(typingDots(page)).toBeVisible();
  const aborted = page.waitForEvent('requestfailed', chatRequest);

  await newChatButton(page).click();

  await aborted;
  await expect(title(page)).toHaveText(`Scopri ${HOME_REGION}`);
  await expect(sendButton(page)).toBeVisible();
  await expect(stopButton(page)).toHaveCount(0);
});

test('the conversation follows the newest message', async ({ page }) => {
  await openChat(page, PHONE_WIDTH);
  await askAQuestion(page);
  await log(page).evaluate((list) => (list.scrollTop = 0));

  // Its answer has a picture, which grows the list after the list has been scrolled to its end.
  await sendQuestion(page, 'Ancora uno?');

  await expect(answerSource(page)).toHaveCount(2);
  await expect.poll(() => belowTheFold(page)).toBeLessThanOrEqual(SCROLL_ROUNDING_PX);
});

test('pictures, links, places and tables of an answer are shown', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);

  await askAQuestion(page);

  await expect(answerPicture(page)).toBeVisible();
  await expect(linkTo(log(page), PICTURE.url)).toHaveAccessibleName(
    `Apri immagine: ${PICTURE.alt}`,
  );
  await expect(answerLink(page)).toHaveAttribute('href', LINK.url);
  await expect(answerMapLink(page)).toHaveAttribute('href', PLACE.maps_url);
  const table = answerTable(page);
  await expect(table.locator('th[scope="col"]')).toHaveText(TABLE.headers);
  await expect(cells(table)).toHaveText(TABLE.rows.flat());
});

test('a picture that cannot be loaded is left out, but not its caption', async ({ page }) => {
  const url = 'https://example.com/missing.webp';
  await page.route(url, (route) => route.fulfill({ status: NOT_FOUND }));
  await openChat(page, DESKTOP_WIDTH);
  await answerWith(page, { ...CHAT_ANSWER, images: [{ url, alt: PICTURE.alt }] });

  await askAQuestion(page);

  await expect(answerPicture(page)).toHaveCount(0);
  await expect(linkTo(log(page), url)).toHaveCount(0);
  await expect(saveButton(page, PICTURE.alt)).toBeVisible();
});

test('a bookmark is saved, said and undone', async ({ page }) => {
  const { requests } = await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);
  const posted = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/saved-items'),
  );

  await saveButton(page, PLACE.place_name).click();

  expect((await posted).postDataJSON()).toMatchObject({
    name: PLACE.place_name,
    category: 'WINE',
    address: PLACE.address,
    mapsUrl: PLACE.maps_url,
  });
  await expect(removeButton(page, PLACE.place_name)).toBeVisible();
  // The label already tells the state, which a pressed state on top of it would contradict.
  await expect(removeButton(page, PLACE.place_name)).not.toHaveAttribute('aria-pressed');
  await expect(noticeMessage(page)).toHaveText('Aggiunto ai salvati');
  await undoOrCancelButton(page).click();
  await expect(saveButton(page, PLACE.place_name)).toBeVisible();
  await expect.poll(() => savedItemRequests(requests, 'DELETE')).toHaveLength(1);
});

test('"Annulla" pressed while the save is in flight removes it once it has answered', async ({
  page,
}) => {
  const { requests } = await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);
  const answer = heldAnswer();
  await page.route(SAVED_LIST_URL, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await answer.released;
    await route.fallback();
  });
  await saveButton(page, PLACE.place_name).click();

  await undoOrCancelButton(page).click();

  await expect(saveButton(page, PLACE.place_name)).toBeVisible();
  expect(savedItemRequests(requests, 'DELETE')).toHaveLength(0);
  answer.release();
  await expect.poll(() => savedItemRequests(requests, 'DELETE')).toHaveLength(1);
  await expect(saveButton(page, PLACE.place_name)).toBeVisible();
});

test('"Annulla" still works once the chat has been left', async ({ page }) => {
  const { requests } = await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);
  const saved = page.waitForResponse((response) => response.request().method() === 'POST');
  await saveButton(page, PLACE.place_name).click();
  await saved;
  await navigationLink(page, 'Salvati').click();
  await expect(page).toHaveURL(SAVED_PATH);

  await undoOrCancelButton(page).click();

  await expect.poll(() => savedItemRequests(requests, 'DELETE')).toHaveLength(1);
});

test('a bookmark that cannot be saved is said in Italian and left unpressed', async ({ page }) => {
  await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);
  await page.route(SAVED_LIST_URL, (route) =>
    route.request().method() === 'POST' ? route.fulfill(BODILESS_FAILURE) : route.fallback(),
  );

  await saveButton(page, LINK.text).click();

  // The notice it replaces is still on the page while it leaves.
  await expect(noticeMessage(page).last()).toHaveText(`Impossibile salvare "${LINK.text}"`);
  await expect(saveButton(page, LINK.text)).toBeVisible();
  await expect(undoOrCancelButton(page)).toHaveCount(0);
});

test('links of an answer open in a new tab', async ({ page, context }) => {
  await fakeExternalSites(page);
  await openChat(page, DESKTOP_WIDTH);
  await askAQuestion(page);
  const opened = context.waitForEvent('page');

  await answerLinkNamed(page, SOURCE.title).click();

  await expect(await opened).toHaveURL(SOURCE.url);
});

test('a link in the text of an answer opens in a new tab', async ({ page, context }) => {
  await fakeExternalSites(page);
  await openChat(page, DESKTOP_WIDTH);
  await answerWith(page, { ...CHAT_ANSWER, text: `Vedi [il sito](${LINK.url}).` });
  await askAQuestion(page);
  const opened = context.waitForEvent('page');

  await answerLinkNamed(page, 'il sito').click();

  await expect(await opened).toHaveURL(LINK.url);
  await expect(userMessage(page, QUESTION)).toBeVisible();
});

test('a press just outside the drawn send button still sends', async ({ page }) => {
  await openChat(page, PHONE_WIDTH);
  await composer(page).fill(QUESTION);
  const drawn = await boundingBoxOf(sendButton(page));
  // Just inside the top edge of a target that reaches the smallest size a finger takes.
  const overhang = (MIN_TOUCH_TARGET_PX - drawn.height) / 2;

  await page.mouse.click(drawn.x + drawn.width / 2, drawn.y - overhang + 1);

  await expect(userMessage(page, QUESTION)).toBeVisible();
});

test('the chips above the composer show from 600px', async ({ page }) => {
  await openChat(page, PHONE_WIDTH);
  await expect(locationButton(page)).toBeHidden();

  await page.setViewportSize({ width: MEDIUM_WIDTH, height: VIEWPORT_HEIGHT });

  await expect(locationButton(page)).toBeVisible();
});

test('a shared position names the comune and goes with the question', async ({ page, context }) => {
  const [{ name, latitude, longitude }] = COMUNI;
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude, longitude });
  await openChat(page, DESKTOP_WIDTH);

  await locationButton(page).click();

  await expect(mainContent(page).getByText(name, { exact: true })).toBeVisible();
  await expect(locationButton(page)).toHaveCount(0);
  const sent = page.waitForRequest(chatRequest);
  await sendQuestion(page);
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
  await openChat(page, DESKTOP_WIDTH);

  await locationButton(page).click();

  await expect(locationButton(page)).toHaveCount(0);
});

test('a region without a knowledge base says so', async ({ page }) => {
  await rememberRegion(page, OTHER_REGION_ID);
  await mockBackend(page);
  await page.goto('/');

  await expect(statuses(log(page)).filter({ hasText: 'knowledge base' })).toContainText(
    'La knowledge base per Toscana è in preparazione',
  );
  await expect(mainContent(page).getByText('Knowledge base in arrivo')).toBeVisible();
});

// A Material button can be drawn smaller than the area that takes the press. Rounded, because
// layout can report a 48px box as a fraction under it.
const touchTargetHeight = async (control: Locator) => {
  const target = control.locator('.mat-mdc-button-touch-target');
  const bounds = await ((await target.count()) ? target : control).boundingBox();
  return Math.round(bounds!.height);
};

test('what can be pressed in the chat is big enough to touch', async ({ page }) => {
  await openChat(page, PHONE_WIDTH);
  expect(await touchTargetHeight(suggestedPrompt(page))).toBeGreaterThanOrEqual(
    MIN_TOUCH_TARGET_PX,
  );
  await askAQuestion(page);

  const controls = [
    saveButton(page, PLACE.place_name),
    saveButton(page, LINK.text),
    answerLink(page),
    answerMapLink(page),
    answerLinkNamed(page, SOURCE.title),
    buttons(followUpQuestions(page)).first(),
  ];

  for (const control of controls) {
    expect(await touchTargetHeight(control)).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
  }
});

test('all that is in the field is sent, even when Enter beats the next render', async ({
  page,
}) => {
  await openChat(page, DESKTOP_WIDTH);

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
  await openChat(page, PHONE_WIDTH);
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
  await openChat(page, DESKTOP_WIDTH);
  await answerWith(page, {
    text: 'Ecco',
    links: [{ text: '', url: LINK.url }],
    map_links: [{ place_name: '', address: PLACE.address, maps_url: PLACE.maps_url }],
  });

  await sendQuestion(page);

  await expect(answerLinkNamed(page, PLACE.address)).toBeVisible();
  await expect(linkTo(log(page), LINK.url)).toBeVisible();
  await expect(anyBookmarkButton(page)).toHaveCount(0);
});

test('long names and wide tables never widen a small phone', async ({ page }) => {
  const long = 'Azienda Agricola San Giovanni al Natisone e Manzano di Sopra';
  await openChat(page, SMALL_PHONE_WIDTH);
  await answerWith(page, {
    ...CHAT_ANSWER,
    text: `${long} https://example.com/${'a'.repeat(80)}`,
    links: [{ text: long, url: LINK.url }],
    map_links: [{ place_name: long, address: long, maps_url: PLACE.maps_url }],
    images: [{ url: PICTURE.url, alt: long }],
    tables: [{ title: long, headers: [long, long], rows: [[long, long]] }],
    sources: [{ title: long, url: SOURCE.url }],
  });
  await sendQuestion(page);
  await expect(removeButton(page, long).or(saveButton(page, long)).first()).toBeVisible();

  expect(await sidewaysOverflow(log(page))).toBeLessThanOrEqual(0);
});
