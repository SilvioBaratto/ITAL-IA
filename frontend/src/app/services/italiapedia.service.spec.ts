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
const UDINE_ID = 'comune-udine';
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

      service.fetchStats(FRIULI_ID, UDINE_ID);

      expect(replaced.cancelled).toBe(true);
      pendingRequest().flush(STATS);
      expect(service.stats()).toEqual(STATS);
      expect(service.statsError()).toBe(false);
    });

    it('keeps the numbers of a region while those of one of its comuni are on their way', () => {
      service.fetchStats(FRIULI_ID);
      pendingRequest().flush(STATS);

      service.fetchStats(FRIULI_ID, UDINE_ID);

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
    it('says that a list failed, reports why, and asks again when told to', () => {
      service.fetchComuni(FRIULI_ID);
      comuniRequest().flush(null, SERVER_ERROR);

      expect(service.comuniFailures().has(FRIULI_ID)).toBe(true);
      expect(reportedErrors).toEqual(reportedServerError);
      service.fetchComuni(FRIULI_ID);

      expect(service.comuniFailures().has(FRIULI_ID)).toBe(false);
      comuniRequest().flush({ data: [], total: 0 });
    });

    it('asks for a list only once while it is on its way, and not again once it has it', () => {
      service.fetchComuni(FRIULI_ID);
      service.fetchComuni(FRIULI_ID);

      comuniRequest().flush({ data: [], total: 0 });
      service.fetchComuni(FRIULI_ID);

      httpMock.expectNone(requestTo(COMUNI_ENDPOINT));
    });

    it('asks for the whole list, and gives its coordinates as numbers', () => {
      service.fetchComuni(FRIULI_ID);
      const request = comuniRequest();

      expect(request.request.params.toString()).toBe(`regionId=${FRIULI_ID}&limit=1000`);
      request.flush({ data: [{ id: UDINE_ID, latitude: '46.07', longitude: 13.23 }], total: 1 });
      expect(service.comuniStore().get(FRIULI_ID)).toMatchObject([
        { id: UDINE_ID, latitude: 46.07, longitude: 13.23 },
      ]);
    });
  });

  describe('category pages', () => {
    const previewState = () =>
      service.categoryStore().get(buildCategoryKey(FRIULI_ID, null, 'RESTAURANT', 'preview'));
    const listState = () =>
      service.categoryStore().get(buildCategoryKey(FRIULI_ID, null, 'RESTAURANT', 'paginated'));
    const loadPreview = () => service.loadCategoryPreview(FRIULI_ID, null, 'RESTAURANT');
    const loadPage = (offset: number) =>
      service.loadCategoryPage(FRIULI_ID, null, 'RESTAURANT', offset);

    it('asks for a short preview of the best documented places, and for full pages', () => {
      loadPreview();
      const preview = placesRequest();
      service.loadCategoryPage(FRIULI_ID, UDINE_ID, 'RESTAURANT', 0);
      const page = placesRequest();

      expect(preview.request.params.toString()).toBe(
        `regionId=${FRIULI_ID}&category=RESTAURANT&limit=6&offset=0&order=curated`,
      );
      expect(page.request.params.toString()).toBe(
        `regionId=${FRIULI_ID}&category=RESTAURANT&limit=50&offset=0&order=default&comuneId=${UDINE_ID}`,
      );
      preview.flush({ data: [], total: 0 });
      page.flush({ data: [], total: 0 });
    });

    it('marks a preview that failed, reports why, and asks for it again', () => {
      loadPreview();
      placesRequest().flush(null, SERVER_ERROR);

      expect(previewState()).toMatchObject({ failed: true, loading: false });
      expect(reportedErrors).toEqual(reportedServerError);
      loadPreview();

      placesRequest().flush({ data: [PLACE], total: 1 });
      expect(previewState()).toMatchObject({ failed: false, items: [PLACE] });
    });

    it('asks for a preview only once while it is on its way, and not again once it has it', () => {
      loadPreview();
      loadPreview();

      placesRequest().flush({ data: [PLACE], total: 1 });
      loadPreview();

      httpMock.expectNone(requestTo(PLACES_ENDPOINT));
    });

    it('asks for a later page only when places are missing from its offset on', () => {
      loadPage(0);
      loadPage(0);
      placesRequest().flush({ data: [PLACE, PLACE], total: 3 });
      loadPage(1);
      httpMock.expectNone(requestTo(PLACES_ENDPOINT));

      loadPage(2);
      placesRequest().flush({ data: [PLACE], total: 3 });
      loadPage(3);

      httpMock.expectNone(requestTo(PLACES_ENDPOINT));
      expect(listState()!.items).toHaveLength(3);
    });

    it('starts a list again from its first page, still knowing how long it is', () => {
      loadPage(0);
      placesRequest().flush({ data: [PLACE], total: 3 });

      loadPage(0);

      expect(listState()).toMatchObject({ loading: true, items: [], total: 3 });
      placesRequest().flush({ data: [PLACE], total: 3 });
      expect(listState()!.items).toHaveLength(1);
    });

    it('keeps the places of earlier pages when a later one fails, and loads it on request', () => {
      loadPage(0);
      placesRequest().flush({ data: [PLACE], total: 2 });
      loadPage(1);
      placesRequest().flush(null, SERVER_ERROR);

      expect(listState()).toMatchObject({ failed: true, items: [PLACE], total: 2 });
      expect(reportedErrors).toEqual(reportedServerError);
      loadPage(1);

      expect(listState()).toMatchObject({ failed: false, loading: true });
      placesRequest().flush({ data: [PLACE], total: 2 });
      expect(listState()!.items).toHaveLength(2);
    });

    it('marks a first page that failed', () => {
      loadPage(0);

      placesRequest().flush(null, SERVER_ERROR);

      expect(listState()).toMatchObject({ failed: true, loading: false, items: [] });
    });

    it.each([
      ['arrives', { data: [PLACE], total: 2 }, undefined],
      ['fails', null, SERVER_ERROR],
    ])('throws away a later page that %s after its list was dropped', (_, body, status) => {
      loadPage(0);
      placesRequest().flush({ data: [PLACE], total: 2 });
      loadPage(1);
      const laterPage = placesRequest();

      service.resetPaginatedCategories();
      laterPage.flush(body, status);

      expect(listState()).toBeUndefined();
    });

    it('asks for no later page of a list it does not have', () => {
      loadPage(1);

      httpMock.expectNone(requestTo(PLACES_ENDPOINT));
    });
  });
});
