const STORAGE_KEY = 'italiapedia.geoBanner.dismissed';

/**
 * The location suggestions the user turned down, as kept by this browser.
 *
 * @param report - told why they could not be read, in which case there are none
 */
export function readDismissedSuggestions(report: (error: unknown) => void): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((key) => typeof key === 'string') : []);
  } catch (error) {
    report(error);
    return new Set();
  }
}

/**
 * Keeps the turned down suggestions for later visits.
 *
 * @param keys - all of them, replacing what was kept
 * @param report - told why they could not be kept, as in a full or private storage
 */
export function storeDismissedSuggestions(
  keys: ReadonlySet<string>,
  report: (error: unknown) => void,
): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...keys]));
  } catch (error) {
    report(error);
  }
}
