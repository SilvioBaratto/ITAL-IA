import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpRequest, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../environments/environment';
import { PoiStatItem, PointOfInterest } from '../models/poi.model';
import { buildCategoryKey, ItaliapediaService } from './italiapedia.service';

const STATS_ENDPOINT = `${environment.apiUrl}poi/stats`;
const PLACES_ENDPOINT = `${environment.apiUrl}poi`;
const COMUNI_ENDPOINT = `${environment.apiUrl}comuni`;
const FRIULI_ID = 'friuli-venezia-giulia';
const VENETO_ID = 'veneto';
const STATS: PoiStatItem[] = [{ category: 'RESTAURANT', count: 3 }];
const SERVER_ERROR = { status: 500, statusText: 'Server Error' };

const PLACE: PointOfInterest = {
  id: 'poi-1',
  name: 'Trattoria al Faro',
  category: 'RESTAURANT',
  comuneId: 'comune-trieste',
  address: null,
  websiteUrl: null,
  mapsUrl: null,
  imageUrl: null,
  description: null,
  createdAt: '2026-01-15T10:00:00Z',
  updatedAt: '2026-01-15T10:00:00Z',
};

describe('ItaliapediaService', () => {
  let service: ItaliapediaService;
  let httpMock: HttpTestingController;
  let reportedErrors: unknown[];

  beforeEach(() => {
    reportedErrors = [];
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        {
          provide: ErrorHandler,
          useValue: { handleError: (error: unknown) => reportedErrors.push(error) },
        },
      ],
    });
    service = TestBed.inject(ItaliapediaService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const requestTo = (endpoint: string) => (request: HttpRequest<unknown>) =>
    request.url === endpoint;
  const pendingRequest = () => httpMock.expectOne(requestTo(STATS_ENDPOINT));
  const comuniRequest = () => httpMock.expectOne(requestTo(COMUNI_ENDPOINT));
  const placesRequest = () => httpMock.expectOne(requestTo(PLACES_ENDPOINT));
  const reportedServerError = [expect.objectContaining({ status: SERVER_ERROR.status })];

  describe('stats', () => {
    it('says that the numbers failed, and reports why', () => {
      service.fetchStats(FRIULI_ID);

      pendingRequest().flush(null, SERVER_ERROR);

      expect(service.statsError()).toBe(true);
      expect(service.statsLoading()).toBe(false);
      expect(reportedErrors).toEqual(reportedServerError);
    });

    it('forgets a failure as soon as the numbers are asked for again', () => {
      service.fetchStats(FRIULI_ID);
      pendingRequest().flush(null, SERVER_ERROR);

      service.fetchStats(FRIULI_ID);

      expect(service.statsError()).toBe(false);
      pendingRequest().flush(STATS);
      expect(service.stats()).toEqual(STATS);
      expect(service.statsError()).toBe(false);
    });

    it('gives up a request that a newer one replaces, so that only the newer one counts', () => {
      service.fetchStats(FRIULI_ID);
      const replaced = pendingRequest();

      service.fetchStats(FRIULI_ID, 'comune-udine');

      expect(replaced.cancelled).toBe(true);
      pendingRequest().flush(STATS);
      expect(service.stats()).toEqual(STATS);
      expect(service.statsError()).toBe(false);
    });

    it('keeps the numbers of a region while those of one of its comuni are on their way', () => {
      service.fetchStats(FRIULI_ID);
      pendingRequest().flush(STATS);

      service.fetchStats(FRIULI_ID, 'comune-udine');

      expect(service.stats()).toEqual(STATS);
      pendingRequest().flush([]);
    });

    it('does not let the numbers of one region stand in for those of another', () => {
      service.fetchStats(FRIULI_ID);
      pendingRequest().flush(STATS);

      service.fetchStats(VENETO_ID);

      expect(service.stats()).toEqual([]);
      pendingRequest().flush([]);
    });
  });

  describe('comune list', () => {
    // The service keeps what it loaded, so each test asks for a region of its own.
    it('says that a list failed, reports why, and asks again when told to', () => {
      service.fetchComuni('marche');
      comuniRequest().flush(null, SERVER_ERROR);

      expect(service.comuniFailures().has('marche')).toBe(true);
      expect(reportedErrors).toEqual(reportedServerError);
      service.fetchComuni('marche');

      expect(service.comuniFailures().has('marche')).toBe(false);
      comuniRequest().flush({ data: [], total: 0 });
    });

    it('asks for a list only once while it is on its way, and not again once it has it', () => {
      service.fetchComuni('umbria');
      service.fetchComuni('umbria');

      comuniRequest().flush({ data: [], total: 0 });
      service.fetchComuni('umbria');

      httpMock.expectNone(requestTo(COMUNI_ENDPOINT));
    });
  });

  describe('category pages', () => {
    // The service keeps every page it loaded, so each test uses a region of its own.
    const previewState = (regionId: string) =>
      service.categoryStore().get(buildCategoryKey(regionId, null, 'RESTAURANT', 'preview'));
    const listState = (regionId: string) =>
      service.categoryStore().get(buildCategoryKey(regionId, null, 'RESTAURANT', 'paginated'));

    it('marks a preview that failed, reports why, and asks for it again', () => {
      service.loadCategoryPreview('lazio', null, 'RESTAURANT');
      placesRequest().flush(null, SERVER_ERROR);

      expect(previewState('lazio')).toMatchObject({ failed: true, loading: false });
      expect(reportedErrors).toEqual(reportedServerError);
      service.loadCategoryPreview('lazio', null, 'RESTAURANT');

      placesRequest().flush({ data: [PLACE], total: 1 });
      expect(previewState('lazio')).toMatchObject({ failed: false, items: [PLACE] });
    });

    it('asks for a preview only once while it is on its way, and not again once it has it', () => {
      service.loadCategoryPreview('puglia', null, 'RESTAURANT');
      service.loadCategoryPreview('puglia', null, 'RESTAURANT');

      placesRequest().flush({ data: [PLACE], total: 1 });
      service.loadCategoryPreview('puglia', null, 'RESTAURANT');

      httpMock.expectNone(requestTo(PLACES_ENDPOINT));
    });

    it('keeps the places of earlier pages when a later one fails, and loads it on request', () => {
      service.loadCategoryPage('molise', null, 'RESTAURANT', 0);
      placesRequest().flush({ data: [PLACE], total: 2 });
      service.loadCategoryPage('molise', null, 'RESTAURANT', 1);
      placesRequest().flush(null, SERVER_ERROR);

      expect(listState('molise')).toMatchObject({ failed: true, items: [PLACE], total: 2 });
      expect(reportedErrors).toEqual(reportedServerError);
      service.loadCategoryPage('molise', null, 'RESTAURANT', 1);

      expect(listState('molise')).toMatchObject({ failed: false, loading: true });
      placesRequest().flush({ data: [PLACE], total: 2 });
      expect(listState('molise')!.items).toHaveLength(2);
    });

    it('marks a first page that failed', () => {
      service.loadCategoryPage('sicilia', null, 'RESTAURANT', 0);

      placesRequest().flush(null, SERVER_ERROR);

      expect(listState('sicilia')).toMatchObject({ failed: true, loading: false, items: [] });
    });
  });
});
