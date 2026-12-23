import type { Locator, Page } from '@playwright/test';

// What the specs read off a drawn page: the room elements take, how far they scroll, and what
// their text looks like.

/** The smallest size the design sets text in. */
const SMALLEST_TEXT_PX = 11;
/** The smallest height and width that take a finger reliably. */
export const MIN_TOUCH_TARGET_PX = 48;

// WCAG's formulas for relative luminance and contrast ratio, on 8-bit sRGB channels.
const CHANNEL_MAX = 255;
const LINEAR_UP_TO = 0.04045;
const LINEAR_DIVISOR = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA = 2.4;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722];
const FLARE = 0.05;

/**
 * Reads where an element is drawn.
 *
 * @param target - an element on the page
 * @returns its bounding box, in CSS pixels from the top left of the window
 * @throws Error when the element is not rendered
 */
export async function boundingBoxOf(target: Locator) {
  const bounds = await target.boundingBox();
  if (!bounds) throw new Error('Element is not rendered');
  return bounds;
}

/**
 * Measures what a sideways scroller, or an element that is not meant to be one, cannot show.
 *
 * @param target - an element on the page
 * @returns how many pixels of its content do not fit its width
 */
export const sidewaysOverflow = (target: Locator) =>
  target.evaluate((element) => element.scrollWidth - element.clientWidth);

/**
 * Prepares a reading of how far an element has been scrolled sideways, to be polled.
 *
 * @param target - an element that scrolls sideways
 * @returns the reading, in pixels from the start
 */
export const scrolledSideways = (target: Locator) => () =>
  target.evaluate((element) => element.scrollLeft);

/**
 * Reads the language that the text of an element is declared to be in, by itself or by an element
 * around it.
 *
 * @param target - an element on the page
 * @returns the language tag, `undefined` when none is declared
 */
export const declaredLanguage = (target: Locator) =>
  target.evaluate((element) => element.closest('[lang]')?.getAttribute('lang'));

/**
 * Asks the browser how it spells a declared value, `light-dark()` and `color-mix()` resolved.
 *
 * @param page - a page of the app, whose tokens the value may name
 * @param declared - the value as a style sheet would write it
 * @param property - the CSS property to read it back through, a real one so that it resolves
 * @returns the computed value
 */
export const resolveStyle = (page: Page, declared: string, property = 'color') =>
  page.evaluate(
    ([value, name]) => {
      const element = document.body.appendChild(document.createElement('div'));
      element.style.setProperty(name, value);
      const computed = getComputedStyle(element).getPropertyValue(name);
      element.remove();
      return computed;
    },
    [declared, property] as const,
  );

// The two colours as the browser paints them: the backgrounds of the element and of those around
// it laid over one another, then its text colour laid over the result.
const paintedColours = (words: Locator) =>
  words.evaluate((element) => {
    // One pixel is enough for the browser to lay one colour over another.
    const PIXEL = 1;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PIXEL;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const paint = (colour: string) => {
      context.fillStyle = colour;
      context.fillRect(0, 0, PIXEL, PIXEL);
      return Array.from(context.getImageData(0, 0, PIXEL, PIXEL).data);
    };
    const paintBackgrounds = (node: Element): number[] => {
      if (node.parentElement) paintBackgrounds(node.parentElement);
      return paint(getComputedStyle(node).backgroundColor);
    };
    const behind = paintBackgrounds(element);
    return { behind, text: paint(getComputedStyle(element).color) };
  });

const linearised = (channel: number) => {
  const share = channel / CHANNEL_MAX;
  return share <= LINEAR_UP_TO
    ? share / LINEAR_DIVISOR
    : ((share + GAMMA_OFFSET) / (1 + GAMMA_OFFSET)) ** GAMMA;
};

// Only red, green and blue have a weight: alpha, which follows them, is left out.
const luminance = (channels: number[]) =>
  LUMINANCE_WEIGHTS.reduce((sum, weight, index) => sum + weight * linearised(channels[index]), 0);

/**
 * Measures how far the words of an element stand out from what is painted behind them.
 *
 * @param words - an element with a plain colour behind it, not a picture or a gradient
 * @returns the WCAG contrast ratio, from 1 to 21
 */
export async function contrastOf(words: Locator): Promise<number> {
  const { behind, text } = await paintedColours(words);
  const [lighter, darker] = [luminance(behind), luminance(text)].sort((one, other) => other - one);
  return (lighter + FLARE) / (darker + FLARE);
}

const drawnText = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('body *'))
      .filter(
        (element) =>
          element.checkVisibility() &&
          Array.from(element.childNodes).some(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
          ),
      )
      .map((element) => {
        const style = getComputedStyle(element);
        return {
          words: element.textContent?.trim(),
          size: parseFloat(style.fontSize),
          spacing: style.letterSpacing,
          isCapitals: style.textTransform === 'uppercase',
        };
      }),
  );

/**
 * Finds the text that is letter-spaced although it is not set in capitals, which the design never
 * does: any entry is spacing that a component brought with it.
 *
 * @param page - a page that has finished drawing
 * @returns each such run of words with its spacing
 */
export const spacedText = async (page: Page) =>
  (await drawnText(page))
    .filter((run) => !run.isCapitals && parseFloat(run.spacing) > 0)
    .map((run) => `${run.words}: ${run.spacing}`);

/**
 * Finds the text set below the smallest size of the design.
 *
 * @param page - a page that has finished drawing
 * @returns each such run of words with its size
 */
export const smallText = async (page: Page) =>
  (await drawnText(page))
    .filter((run) => run.size < SMALLEST_TEXT_PX)
    .map((run) => `${run.words}: ${run.size}px`);
