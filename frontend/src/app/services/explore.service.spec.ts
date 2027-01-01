import { TestBed } from '@angular/core/testing';
import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ExploreService } from './explore.service';
import { RegionService } from './region.service';
import { Region } from '../models/region.model';
import { ExploreData } from '../models/explore.model';

const FRIULI: Region = {
  id: 'friuli-venezia-giulia',
  name: 'Friuli Venezia Giulia',
  group: 'nord',
  hasKB: true,
};
const TOSCANA: Region = { id: 'toscana', name: 'Toscana', group: 'centro', hasKB: false };

const MOCK_DATA: ExploreData = {
  regionId: 'friuli-venezia-giulia',
  categories: [
    { id: 'food', label: 'Cibo', prompts: [{ text: 'Pizza', fullPrompt: 'Tell me about pizza' }] },
  ],
};

const DEFAULT_DATA: ExploreData = {
  regionId: '_default',
  categories: [{ id: 'default', label: 'Default', prompts: [] }],
};

describe('ExploreService', () => {
  let service: ExploreService;
  let httpMock: HttpTestingController;
  let regionSignal: ReturnType<typeof signal<Region>>;

  function setup(): void {
    regionSignal = signal<Region>(FRIULI);
    const fakeRegionService = { selectedRegion: regionSignal };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: RegionService, useValue: fakeRegionService },
      ],
    });

    service = TestBed.inject(ExploreService);
    httpMock = TestBed.inject(HttpTestingController);
    TestBed.tick(); // flush initial effect so HTTP request is queued
  }

  afterEach(() => {
    httpMock?.verify();
  });

  it('queues an HTTP request for the initial region on construction', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').flush(MOCK_DATA);
    expect(service.prompts().length).toBe(1);
  });

  it('loading is true while the request is pending and false after', () => {
    setup();
    expect(service.loading()).toBe(true);
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').flush(MOCK_DATA);
    expect(service.loading()).toBe(false);
  });

  it('error is false on successful load', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').flush(MOCK_DATA);
    expect(service.error()).toBe(false);
  });

  it('falls back to _default.json when the region file returns an error', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').error(new ErrorEvent('404'));
    httpMock.expectOne('assets/explore/_default.json').flush(DEFAULT_DATA);
    expect(service.prompts()[0].id).toBe('default');
    expect(service.loading()).toBe(false);
  });

  it('sets error=true and empty prompts when _default.json also fails', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').error(new ErrorEvent('404'));
    httpMock.expectOne('assets/explore/_default.json').error(new ErrorEvent('404'));
    expect(service.error()).toBe(true);
    expect(service.prompts()).toEqual([]);
    expect(service.loading()).toBe(false);
  });

  it('loads new region data when selectedRegion changes', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').flush(MOCK_DATA);

    regionSignal.set(TOSCANA);
    TestBed.tick();
    httpMock.expectOne('assets/explore/toscana.json').flush(MOCK_DATA);
    expect(service.prompts().length).toBe(1);
  });

  it('serves cached data without an HTTP call on a repeated request for the same region', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').flush(MOCK_DATA);

    // Change away then back
    regionSignal.set(TOSCANA);
    TestBed.tick();
    httpMock.expectOne('assets/explore/toscana.json').flush(MOCK_DATA);

    regionSignal.set(FRIULI);
    TestBed.tick();
    httpMock.expectNone('assets/explore/friuli-venezia-giulia.json'); // cache hit
    expect(service.prompts().length).toBe(1);
  });

  it('uses cached _default.json for a second fallback without a new HTTP call', () => {
    setup();
    // First region fails — loads _default
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').error(new ErrorEvent('404'));
    httpMock.expectOne('assets/explore/_default.json').flush(DEFAULT_DATA);

    // Second region also fails — should use cached _default
    regionSignal.set(TOSCANA);
    TestBed.tick();
    httpMock.expectOne('assets/explore/toscana.json').error(new ErrorEvent('404'));
    httpMock.expectNone('assets/explore/_default.json');
    expect(service.prompts()[0].id).toBe('default');
  });

  describe('reporting failures', () => {
    const report = vi.fn();
    const regionFile = () => httpMock.expectOne('assets/explore/friuli-venezia-giulia.json');
    const defaultFile = () => httpMock.expectOne('assets/explore/_default.json');
    const answer = (status: number) => ({ status, statusText: String(status) });
    const withStatus = (status: number) => expect.objectContaining({ status });

    beforeEach(() => {
      report.mockClear();
      TestBed.configureTestingModule({
        providers: [{ provide: ErrorHandler, useValue: { handleError: report } }],
      });
      setup();
    });

    it('says nothing about a region that has no file of its own', () => {
      regionFile().flush('', answer(404));
      defaultFile().flush(DEFAULT_DATA);

      expect(report).not.toHaveBeenCalled();
    });

    it('says nothing when the host answers a missing file with its HTML page', () => {
      // The testing backend does not parse, so the parse failure is given as `HttpClient` words it.
      const unparsed = Object.assign(new ProgressEvent('error'), { text: '<!doctype html>' });
      regionFile().error(unparsed, answer(200));
      defaultFile().flush(DEFAULT_DATA);

      expect(report).not.toHaveBeenCalled();
    });

    it('reports a file that is there and cannot be parsed', () => {
      const unparsed = Object.assign(new ProgressEvent('error'), { text: '{"categories": [' });
      regionFile().error(unparsed, answer(200));
      defaultFile().flush(DEFAULT_DATA);

      expect(report.mock.calls).toEqual([[withStatus(200)]]);
    });

    it('reports why the region file failed although the default one serves', () => {
      regionFile().flush('', answer(500));
      defaultFile().flush(DEFAULT_DATA);

      expect(report.mock.calls).toEqual([[withStatus(500)]]);
    });

    it('reports the failure of the default file', () => {
      regionFile().flush('', answer(404));
      defaultFile().flush('', answer(404));

      expect(report.mock.calls).toEqual([[withStatus(404)]]);
    });
  });

  it('drops the request for a region that was left before it was answered', () => {
    setup();
    httpMock.expectOne('assets/explore/friuli-venezia-giulia.json').flush(MOCK_DATA);
    regionSignal.set(TOSCANA);
    TestBed.tick();
    const left = httpMock.expectOne('assets/explore/toscana.json');

    regionSignal.set(FRIULI);
    TestBed.tick();

    expect(left.cancelled).toBe(true);
    expect(service.loading()).toBe(false);
    expect(service.prompts()).toEqual(MOCK_DATA.categories);
  });
});
