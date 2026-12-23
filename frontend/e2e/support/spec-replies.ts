import type { Page } from '@playwright/test';
import type { StreamChunk } from '../../src/app/models/chat.model';
import type { SavedItem } from '../../src/app/models/saved-item.model';
import { answerStream, eventStream, OK, SERVER_ERROR } from './app-elements';
import { json } from './mock-backend';

// What a spec serves itself in place of the fake backend's replies.

/** Lets the app read a reply that a spec serves itself. */
export const CORS = { 'access-control-allow-origin': '*' };
/** The request for the list of saved places, and the one that adds to it. */
export const SAVED_LIST_URL = /\/api\/v1\/saved-items(\?.*)?$/;
/** A request about one saved place. */
export const SAVED_ITEM_URL = /\/api\/v1\/saved-items\/[^/?]+$/;
const EXTERNAL_SITES = /^https:\/\/(maps\.)?example\.com\//;
/** The page size that a faked list of saved places states. */
const STATED_PAGE_SIZE = 20;

/** A server that failed and said nothing about it. */
export const BODILESS_FAILURE = { status: SERVER_ERROR, headers: CORS };

/**
 * Builds a JSON reply that the app can read.
 *
 * @param payload - what the body holds
 * @param status - the HTTP status, a success by default
 * @returns what to fulfil the request with
 */
export const jsonReply = (payload: unknown, status = OK) => ({
  ...json(payload, status),
  headers: CORS,
});

/**
 * Builds the reply of a server that failed.
 *
 * @param message - the server's own words about the failure
 * @returns what to fulfil the request with
 */
export const serverRefusal = (message = 'Server error') => jsonReply({ message }, SERVER_ERROR);

/**
 * Builds the reply that lists saved places.
 *
 * @param data - the places of this page
 * @param total - how many there are on the server, by default no more than these
 * @returns what to fulfil the request with
 */
export const savedListReply = (data: SavedItem[], total = data.length) =>
  jsonReply({ data, total, limit: STATED_PAGE_SIZE, offset: 0 });

/**
 * Builds a whole chat stream.
 *
 * @param chunks - what the stream delivers, in order; none leaves it empty
 * @returns what to fulfil the request with
 */
export const streamReply = (...chunks: StreamChunk[]) => ({
  status: OK,
  headers: CORS,
  ...eventStream(...chunks),
});

/**
 * Builds a chat stream that delivers a whole answer at once.
 *
 * @param answer - what the model is to have answered
 * @returns what to fulfil the request with
 */
export const answerReply = (answer: StreamChunk['data']) => ({
  status: OK,
  headers: CORS,
  ...answerStream(answer),
});

/**
 * Holds a server answer back until the test has seen the state before it.
 *
 * @returns `released`, which the route handler awaits, and `release`, which resolves it
 */
export function heldAnswer() {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  return { release, released };
}

/**
 * Keeps the sites that places and answers link to off the network, also in the tabs they open.
 *
 * @param page - any page of the browser context to fake them for
 */
export async function fakeExternalSites(page: Page): Promise<void> {
  await page.context().route(EXTERNAL_SITES, (route) => route.fulfill({ body: 'external' }));
}
