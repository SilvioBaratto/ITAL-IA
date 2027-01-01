// Where a visitor was heading when asked to sign in. Google sends the browser back to `/`, so the
// path has to outlive the page.

const STORAGE_KEY = 'italia-return-path';
// One leading slash: `//host` and `/\host` name another site.
const INTERNAL_PATH = /^\/(?![/\\])/;

const isAuthErrorFragment = (fragment: string) => fragment.startsWith('error=');

/**
 * Tells whether an address is Supabase sending the browser back with a failure.
 *
 * @param address - a path with its query and fragment
 * @returns true when either of the two reports an error
 */
export function isAuthErrorReturn(address: string): boolean {
  const [page, fragment = ''] = address.split('#');
  return new URLSearchParams(page.split('?')[1]).has('error') || isAuthErrorFragment(fragment);
}

/**
 * Makes an address safe to keep in the history: Google sign-in returns the session's tokens in the
 * fragment.
 *
 * @param address - a path with its query and fragment
 * @returns the address without its fragment, unless the fragment reports a failed sign-in
 */
export function withoutSessionFragment(address: string): string {
  const [page, fragment] = address.split('#');
  return fragment === undefined || isAuthErrorFragment(fragment) ? address : page;
}

/**
 * Keeps the page to open after sign-in, for this tab. Anything but a path of this app forgets the
 * one kept before, and the return from a failed sign-in leaves it as it is.
 *
 * @param returnUrl - the path the visitor was turned away from, if any
 * @param report - told why the path could not be kept, as where site storage is blocked
 */
export function rememberReturnPath(
  returnUrl: string | undefined,
  report: (error: unknown) => void,
): void {
  if (returnUrl && isAuthErrorReturn(returnUrl)) return;
  try {
    if (returnUrl && INTERNAL_PATH.test(returnUrl)) {
      sessionStorage.setItem(STORAGE_KEY, withoutSessionFragment(returnUrl));
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch (error) {
    // Blocked site storage throws, and signing in must not depend on this convenience.
    report(error);
  }
}

/**
 * Gives the page to open after sign-in, once.
 *
 * @param report - told why the path could not be read, in which case there is none
 * @returns a path of this app, or `null` when none was kept
 */
export function takeReturnPath(report: (error: unknown) => void): string | null {
  try {
    const path = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return path && INTERNAL_PATH.test(path) ? path : null;
  } catch (error) {
    // Blocked site storage throws; the visitor then simply starts from the chat.
    report(error);
    return null;
  }
}
