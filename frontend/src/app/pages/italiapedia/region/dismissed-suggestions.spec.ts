import { readDismissedSuggestions, storeDismissedSuggestions } from './dismissed-suggestions';

const KEY = 'italiapedia.geoBanner.dismissed';

describe('dismissed location suggestions', () => {
  let reported: unknown[];
  const report = (error: unknown) => reported.push(error);

  beforeEach(() => {
    reported = [];
    localStorage.removeItem(KEY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(KEY);
  });

  it('reads back what was kept', () => {
    storeDismissedSuggestions(new Set(['comune-udine:friuli']), report);

    expect([...readDismissedSuggestions(report)]).toEqual(['comune-udine:friuli']);
    expect(reported).toEqual([]);
  });

  it('has none when nothing was kept, or something that is not a list', () => {
    expect(readDismissedSuggestions(report).size).toBe(0);
    localStorage.setItem(KEY, '{"comune":true}');

    expect(readDismissedSuggestions(report).size).toBe(0);
    expect(reported).toEqual([]);
  });

  it('reports what cannot be read, and goes on with none', () => {
    localStorage.setItem(KEY, 'not json');

    expect(readDismissedSuggestions(report).size).toBe(0);
    expect(reported).toEqual([expect.any(SyntaxError)]);
  });

  it('reports a storage that cannot be written to', () => {
    const full = new DOMException('full', 'QuotaExceededError');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw full;
    });

    storeDismissedSuggestions(new Set(['comune-udine:friuli']), report);

    expect(reported).toEqual([full]);
  });
});
