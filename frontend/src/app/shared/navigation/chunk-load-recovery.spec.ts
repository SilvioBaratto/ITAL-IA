import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationError } from '@angular/router';

import { ToastService } from '../../services/toast.service';
import { LOAD_PAGE, recoverFromChunkLoadFailure } from './chunk-load-recovery';

const CHUNK_URL = 'https://italia.example/chunk-ABC.js';
const NOTICE = 'Impossibile aprire la pagina: controlla la connessione e ricarica';

const failedImport = (message = `Failed to fetch dynamically imported module: ${CHUNK_URL}`) =>
  new TypeError(message);

describe('recoverFromChunkLoadFailure', () => {
  const loadPage = vi.fn();
  const showFailure = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    loadPage.mockClear();
    showFailure.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: LOAD_PAGE, useValue: loadPage },
        { provide: ToastService, useValue: { showFailure } },
      ],
    });
  });

  // Spies outlive their spec, and every spec file shares one global scope.
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  const navigationFailsWith = (error: unknown, url = '/saved') =>
    TestBed.runInInjectionContext(() =>
      recoverFromChunkLoadFailure(new NavigationError(1, url, error)),
    );

  // The notice's code is imported when needed, so it arrives after the handler has returned.
  const noticeShown = () => vi.waitFor(() => expect(showFailure).toHaveBeenCalledWith(NOTICE));

  it.each([
    ['Chrome', `Failed to fetch dynamically imported module: ${CHUNK_URL}`],
    ['Firefox', `error loading dynamically imported module: ${CHUNK_URL}`],
    ['Safari', 'Importing a module script failed.'],
    ['Safari, given a page', "'text/html' is not a valid JavaScript MIME type."],
  ])('loads the address as a new page after a failed import in %s', (_browser, message) => {
    navigationFailsWith(failedImport(message));

    expect(loadPage).toHaveBeenCalledWith('/saved');
    expect(showFailure).not.toHaveBeenCalled();
  });

  it('leaves a failure of another kind alone', () => {
    navigationFailsWith(new Error('Cannot match any routes'));

    expect(loadPage).not.toHaveBeenCalled();
    expect(showFailure).not.toHaveBeenCalled();
  });

  it('says so instead of reloading again when the file is still missing', async () => {
    navigationFailsWith(failedImport());
    navigationFailsWith(failedImport());

    expect(loadPage).toHaveBeenCalledTimes(1);
    await noticeShown();
  });

  it('reloads again for a file that goes missing much later, as after another deploy', () => {
    vi.useFakeTimers();
    navigationFailsWith(failedImport());

    vi.advanceTimersByTime(60_000);
    navigationFailsWith(failedImport(), '/profile');

    expect(loadPage).toHaveBeenLastCalledWith('/profile');
    expect(loadPage).toHaveBeenCalledTimes(2);
  });

  it('keeps the app on screen while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    navigationFailsWith(failedImport());

    await noticeShown();
    expect(loadPage).not.toHaveBeenCalled();
  });

  it('does not reload where it cannot remember having done so, and reports why', async () => {
    const failure = new DOMException('blocked', 'SecurityError');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw failure;
    });
    const report = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();

    navigationFailsWith(failedImport());

    await noticeShown();
    expect(loadPage).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(failure);
  });
});
