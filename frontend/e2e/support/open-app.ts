import { expect, type Page } from '@playwright/test';
import { focusedContent, REGION_STORAGE_KEY, suggestedPrompt } from './app-elements';
import { mockBackend, type MockBackendOptions } from './mock-backend';
import { VIEWPORT_HEIGHT } from './viewports';

// How the specs get to a page of the app on the fake backend, and wait for it there.

/** Which page to open, in what window and against what backend. */
export interface Visit extends MockBackendOptions {
  /** The address to open, the chat by default. */
  path?: string;
  /** The width of the window; the project's own window is kept when left out. */
  width?: number;
  /** The height of a window whose width is set. */
  height?: number;
  /** Registers routes that take precedence over the fake backend's. */
  intercept?: () => Promise<unknown>;
}

/**
 * Opens a page of the app without waiting for it to settle.
 *
 * @param page - a page that has not navigated yet
 * @param visit - where to go and how; a signed-in visit to the chat by default
 * @returns `requests`, the live list of API calls made so far, in order
 */
export async function openApp(
  page: Page,
  { path = '/', width, height = VIEWPORT_HEIGHT, intercept, ...backendOptions }: Visit = {},
) {
  const backend = await mockBackend(page, backendOptions);
  await intercept?.();
  if (width) await page.setViewportSize({ width, height });
  await page.goto(path);
  return backend;
}

/**
 * Opens a page inside the signed-in shell and waits until it can be used.
 *
 * @param page - a page that has not navigated yet
 * @param visit - where to go and how
 * @returns `requests`, the live list of API calls made so far, in order
 */
export async function openShell(page: Page, visit: Visit = {}) {
  const backend = await openApp(page, visit);
  // The shell moves focus to the page shortly after it loads, which would undo an earlier focus or
  // pull the focus out of a dialog.
  await expect(focusedContent(page)).toHaveCount(1);
  return backend;
}

/**
 * Opens the chat and waits until a question can be asked.
 *
 * @param page - a page that has not navigated yet
 * @param width - the width of the window, the project's own when left out
 * @returns `requests`, the live list of API calls made so far, in order
 */
export async function openChat(page: Page, width?: number) {
  const backend = await openShell(page, { width });
  // An answer that arrives before the prompts do gets no follow-up suggestions.
  await expect(suggestedPrompt(page)).toBeVisible();
  return backend;
}

/**
 * Has the app start on a region chosen on an earlier visit.
 *
 * @param page - a page that has not navigated yet
 * @param regionId - the region's identifier
 */
export async function rememberRegion(page: Page, regionId: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [REGION_STORAGE_KEY, regionId],
  );
}

/**
 * Waits for the app to have drawn what it was last told, so that an assertion that something stayed
 * the same does not pass before the app has had the chance to change it.
 *
 * @param page - the page the app runs on
 */
export async function redraw(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}
