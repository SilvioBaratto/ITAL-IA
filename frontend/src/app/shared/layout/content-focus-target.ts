/** The id of the shell's main element, which the skip link and the closing notices lead to. */
export const MAIN_CONTENT_ID = 'main-content';

/**
 * Gives the element to focus to put the user in the page's content. Scroll keys move what holds the
 * focus or what is around it, never what is inside it, and most pages scroll in their own element.
 *
 * @param main - the shell's main element
 * @returns the open page where it scrolls itself, marked `scroll-pane`, and `main` otherwise
 */
export function contentFocusTarget(main: HTMLElement): HTMLElement {
  return main.querySelector<HTMLElement>(':scope > .scroll-pane') ?? main;
}
