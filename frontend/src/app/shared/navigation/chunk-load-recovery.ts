import { DOCUMENT, ErrorHandler, inject, InjectionToken, Injector } from '@angular/core';
import { NavigationError } from '@angular/router';

const LAST_RELOAD_KEY = 'italia-chunk-reload';
// A file that is still missing after a reload would otherwise reload the page for ever.
const RELOAD_COOLDOWN_MS = 60_000;
// Chrome, Firefox and Safari each word a failed `import()` their own way. The last wording is
// Safari's for a missing file that the host answers with the HTML page.
const CHUNK_LOAD_FAILURE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|is not a valid JavaScript MIME type/i;

/** Loads an address as a new page. */
export const LOAD_PAGE = new InjectionToken<(url: string) => void>('LOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const { location } = inject(DOCUMENT);
    return (url) => location.assign(url);
  },
});

// False when session storage is blocked too: without a record, a reload could repeat for ever.
function claimReload(errorHandler: ErrorHandler): boolean {
  try {
    const lastReload = Number(sessionStorage.getItem(LAST_RELOAD_KEY));
    if (Date.now() - lastReload < RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
    return true;
  } catch (error) {
    errorHandler.handleError(error);
    return false;
  }
}

// Loaded when needed: a static import would carry the whole snack bar into the first download. The
// shell imports it too, so once the shell is up this needs no network.
async function showNotice(injector: Injector): Promise<void> {
  try {
    const { ToastService } = await import('../../services/toast.service');
    injector
      .get(ToastService)
      .showFailure('Impossibile aprire la pagina: controlla la connessione e ricarica');
  } catch (error) {
    injector.get(ErrorHandler).handleError(error);
  }
}

/**
 * Answers a navigation that failed because the code of its page would not load, as happens to a tab
 * left open across a deploy: loads the address as a new page, which fetches the current build. While
 * offline, or soon after such a reload, shows a notice instead. Leaves other failures alone.
 *
 * Runs in an injection context: register it with `withNavigationErrorHandler`.
 *
 * @param failure - the failed navigation
 */
export function recoverFromChunkLoadFailure({ url, error }: NavigationError): void {
  if (!(error instanceof Error) || !CHUNK_LOAD_FAILURE.test(error.message)) return;
  // Offline, a reload would trade the app and the open chat for the browser's error page.
  if (navigator.onLine && claimReload(inject(ErrorHandler))) {
    inject(LOAD_PAGE)(url);
    return;
  }
  void showNotice(inject(Injector));
}
