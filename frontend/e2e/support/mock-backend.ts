import { expect, test, type Page, type Route } from '@playwright/test';
import type { PoiCategory, PoiStatItem } from '../../src/app/models/poi.model';
import type { SaveItemRequest, SavedItem } from '../../src/app/models/saved-item.model';
import {
  answerStream,
  corsHeaders,
  NO_CONTENT,
  NOT_FOUND,
  OK,
  SESSION_SECONDS,
  SUPABASE_STORAGE_KEY,
} from './app-elements';
import { CHAT_ANSWER, COMUNI, FAKE_USER, POI_CATALOGUE, REGIONS, SAVED_ITEMS } from './mock-data';

/** How the faked browser presents itself to the app. */
export interface MockBackendOptions {
  theme?: 'light' | 'dark';
  signedIn?: boolean;
}

/** One API call the page made, whether or not a fixture answered it. */
export interface RecordedRequest {
  method: string;
  /** Path below `/api/v1/`, without the query string: `saved-items/saved-1`. */
  path: string;
}

/**
 * Picks out the calls about saved places that were made with one method.
 *
 * @param requests - the calls made so far
 * @param method - the HTTP method, in capitals
 * @returns those calls, in the order they were made
 */
export const savedItemRequests = (requests: RecordedRequest[], method: string) =>
  requests.filter((request) => request.method === method && request.path.startsWith('saved-items'));

interface Reply {
  status: number;
  contentType?: string;
  body?: string;
}

interface ApiCall {
  query: URLSearchParams;
  id: string;
  body: () => unknown;
}

type ApiRoute = [method: string, path: RegExp, reply: (call: ApiCall) => Reply];

/** The most places one request gets, whatever it asks for, so that paging shows with few of them. */
export const POI_PAGE_SIZE = 8;
/** How many places the fake backend offers as places like another one. */
export const RELATED_POI_COUNT = 3;
const NEAREST_COMUNE_DISTANCE_KM = 1.2;
const MS_PER_SECOND = 1000;
const CREATED = 201;

/**
 * Builds a JSON reply, without the headers that depend on who asks.
 *
 * @param payload - what the body holds
 * @param status - the HTTP status, a success by default
 * @returns the reply to complete with headers
 */
export const json = (payload: unknown, status = OK): Reply => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(payload),
});

const noContent = (): Reply => ({ status: NO_CONTENT });

const chatStream = (): Reply => ({ status: OK, ...answerStream(CHAT_ANSWER) });

function pageOf<Item>(items: Item[], query: URLSearchParams, largestPage = Infinity) {
  const offset = Number(query.get('offset') ?? 0);
  const limit = Math.min(Number(query.get('limit') ?? items.length), largestPage);
  return { data: items.slice(offset, offset + limit), total: items.length, limit, offset };
}

/** The places of one comune, or all of them when the request names none. */
function placesOfComune(query: URLSearchParams) {
  const comuneId = query.get('comuneId');
  return POI_CATALOGUE.filter((poi) => !comuneId || poi.comuneId === comuneId);
}

function poiPage(query: URLSearchParams) {
  const category = query.get('category');
  const matches = placesOfComune(query).filter((poi) => !category || poi.category === category);
  return pageOf(matches, query, POI_PAGE_SIZE);
}

function poiStats(query: URLSearchParams): PoiStatItem[] {
  const counts = new Map<PoiCategory, number>();
  for (const { category } of placesOfComune(query)) {
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return Array.from(counts, ([category, count]) => ({ category, count }));
}

function poiById(id: string): Reply {
  const found = POI_CATALOGUE.find((poi) => poi.id === id);
  return found ? json(found) : json({ message: 'Not found' }, NOT_FOUND);
}

function createdSavedItem(request: SaveItemRequest): SavedItem {
  return {
    address: null,
    mapsUrl: null,
    website: null,
    imageUrl: null,
    ...request,
    id: `saved-new-${encodeURIComponent(request.name)}`,
    userId: FAKE_USER.id,
    savedAt: new Date().toISOString(),
  };
}

function nearestComune() {
  const [{ name, province, regionId }] = COMUNI;
  return { name, province, regionId, distance_km: NEAREST_COMUNE_DISTANCE_KM };
}

// First match wins: `poi/stats` has to precede `poi/:id`.
const API_ROUTES: ApiRoute[] = [
  ['GET', /^regions$/, () => json(REGIONS)],
  ['GET', /^saved-items$/, ({ query }) => json(pageOf(SAVED_ITEMS, query))],
  [
    'POST',
    /^saved-items$/,
    ({ body }) => json(createdSavedItem(body() as SaveItemRequest), CREATED),
  ],
  ['DELETE', /^saved-items\/[^/]+$/, noContent],
  ['GET', /^poi$/, ({ query }) => json(poiPage(query))],
  ['GET', /^poi\/stats$/, ({ query }) => json(poiStats(query))],
  [
    'GET',
    /^poi\/([^/]+)\/related$/,
    ({ id }) => json(POI_CATALOGUE.filter((poi) => poi.id !== id).slice(0, RELATED_POI_COUNT)),
  ],
  ['GET', /^poi\/([^/]+)$/, ({ id }) => poiById(id)],
  ['GET', /^comuni$/, ({ query }) => json(pageOf(COMUNI, query))],
  ['GET', /^comuni\/nearest$/, () => json(nearestComune())],
  ['POST', /^chat\/stream$/, chatStream],
  ['DELETE', /^auth\/account$/, noContent],
];

function fakeSession() {
  return {
    access_token: 'e2e',
    refresh_token: 'e2e',
    token_type: 'bearer',
    expires_in: SESSION_SECONDS,
    expires_at: Math.floor(Date.now() / MS_PER_SECOND) + SESSION_SECONDS,
    user: FAKE_USER,
  };
}

function supabaseReply(pathname: string): Reply {
  if (pathname.endsWith('/logout')) return noContent();
  if (pathname.endsWith('/token')) return json(fakeSession());
  if (pathname.endsWith('/user')) return json(FAKE_USER);
  return json({});
}

async function answerApiRequest(
  route: Route,
  requests: RecordedRequest[],
  headers: Record<string, string>,
): Promise<void> {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method();
  const path = url.pathname.split('/api/v1/')[1];
  requests.push({ method, path });

  for (const [routeMethod, pattern, reply] of API_ROUTES) {
    const match = routeMethod === method ? pattern.exec(path) : null;
    if (!match) continue;
    const call = { query: url.searchParams, id: match[1], body: () => request.postDataJSON() };
    return route.fulfill({ ...reply(call), headers });
  }

  // Soft: a throw inside a route handler would leave the request unanswered.
  expect.soft(`${method} ${path}`, 'API request with no mock route').toBe('');
  return route.abort();
}

async function seedSession(page: Page): Promise<void> {
  await page.addInitScript(
    ({ storageKey, session }) => {
      // Once per tab, so that reloading after a sign-out stays signed out.
      if (sessionStorage.getItem('e2e-session-seeded')) return;
      sessionStorage.setItem('e2e-session-seeded', 'true');
      localStorage.setItem(storageKey, JSON.stringify(session));
    },
    { storageKey: SUPABASE_STORAGE_KEY, session: fakeSession() },
  );
}

/**
 * Serves the API and Supabase Auth from fixtures, so a page needs neither a
 * backend nor an account. Call it before the first navigation. A request below
 * `/api/v1` that has no fixture fails the running test.
 *
 * @param page - the page whose network and session are faked
 * @param options - `theme` is the colour scheme the browser reports, light by
 *   default; `signedIn` false leaves the browser without a session
 * @returns `requests`, the live list of API calls made so far, in order
 */
export async function mockBackend(
  page: Page,
  { theme = 'light', signedIn = true }: MockBackendOptions = {},
): Promise<{ requests: RecordedRequest[] }> {
  const requests: RecordedRequest[] = [];
  const headers = corsHeaders(test.info().project.use.baseURL!);

  await page.emulateMedia({ colorScheme: theme });
  if (signedIn) await seedSession(page);
  await page.route('**/api/v1/**', (route) => answerApiRequest(route, requests, headers));
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({
      ...supabaseReply(new URL(route.request().url()).pathname),
      headers,
    }),
  );

  return { requests };
}
