import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../../environments/environment';
import { PointOfInterest } from '../../../models/poi.model';
import { PoiDetailService } from './poi-detail.service';

const PLACE_URL = `${environment.apiUrl}poi/poi-1`;
const SIMILAR_URL = `${PLACE_URL}/related`;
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
const SIMILAR: PointOfInterest = { ...PLACE, id: 'poi-2', name: 'Frasca Da Toni' };

describe('PoiDetailService', () => {
  let service: PoiDetailService;
  let httpMock: HttpTestingController;
  let reportedErrors: unknown[];

  beforeEach(() => {
    reportedErrors = [];
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        PoiDetailService,
        {
          provide: ErrorHandler,
          useValue: { handleError: (error: unknown) => reportedErrors.push(error) },
        },
      ],
    });
    service = TestBed.inject(PoiDetailService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('holds the place and the places like it once they arrive', () => {
    service.loadPlace('poi-1');
    service.loadSimilar('poi-1');

    httpMock.expectOne(PLACE_URL).flush(PLACE);
    httpMock.expectOne(SIMILAR_URL).flush([SIMILAR]);

    expect(service.place()).toEqual(PLACE);
    expect(service.similar()).toEqual([SIMILAR]);
    expect([service.placeFailed(), service.similarFailed()]).toEqual([false, false]);
  });

  it('flags and reports a place that cannot be loaded, and nothing else', () => {
    service.loadPlace('poi-1');

    httpMock.expectOne(PLACE_URL).flush('', SERVER_ERROR);

    expect([service.placeFailed(), service.similarFailed()]).toEqual([true, false]);
    expect(service.place()).toBeNull();
    expect(reportedErrors).toHaveLength(1);
  });

  it('flags and reports similar places that cannot be loaded, and nothing else', () => {
    service.loadSimilar('poi-1');

    httpMock.expectOne(SIMILAR_URL).flush('', SERVER_ERROR);

    expect([service.placeFailed(), service.similarFailed()]).toEqual([false, true]);
    expect(reportedErrors).toHaveLength(1);
  });

  it.each(['../saved-items', 'poi-1?order=curated', '..', '.'])(
    'asks for nothing and says there is no such place for the id "%s"',
    (poiId) => {
      service.loadPlace(poiId);
      service.loadSimilar(poiId);

      expect(httpMock.match(() => true)).toEqual([]);
      expect([service.placeMissing(), service.placeFailed()]).toEqual([true, false]);
      expect(service.similarFailed()).toBe(true);
      expect(reportedErrors).toHaveLength(2);
    },
  );

  it.each([400, 404])('says there is no such place when the API answers %i', (status) => {
    service.loadPlace('poi-1');

    httpMock.expectOne(PLACE_URL).flush('', { status, statusText: 'No such place' });

    expect([service.placeMissing(), service.placeFailed()]).toEqual([true, false]);
    expect(reportedErrors).toHaveLength(1);
  });

  it.each([
    ['www.example.it', 'https://www.example.it'],
    ['//example.it/menu', 'https://example.it/menu'],
    ['www.example.it:8080/menu', 'https://www.example.it:8080/menu'],
    ['http://example.it', 'http://example.it'],
    ['mailto:info@example.it', 'mailto:info@example.it'],
  ])('links the website "%s" as "%s"', (websiteUrl, linked) => {
    service.loadPlace('poi-1');

    httpMock.expectOne(PLACE_URL).flush({ ...PLACE, websiteUrl });

    expect(service.place()!.websiteUrl).toBe(linked);
  });

  it('forgets a failure when asked again', () => {
    service.loadPlace('poi-1');
    service.loadSimilar('poi-1');
    httpMock.expectOne(PLACE_URL).flush('', SERVER_ERROR);
    httpMock.expectOne(SIMILAR_URL).flush('', SERVER_ERROR);

    service.loadPlace('poi-1');
    service.loadSimilar('poi-1');

    expect([service.placeFailed(), service.similarFailed()]).toEqual([false, false]);
    httpMock.expectOne(PLACE_URL);
    httpMock.expectOne(SIMILAR_URL);
  });

  it('gives up a request still unanswered when asked again', () => {
    service.loadPlace('poi-1');
    service.loadSimilar('poi-1');
    const earlier = [httpMock.expectOne(PLACE_URL), httpMock.expectOne(SIMILAR_URL)];

    service.loadPlace('poi-1');
    service.loadSimilar('poi-1');

    expect(earlier.map((request) => request.cancelled)).toEqual([true, true]);
    httpMock.expectOne(PLACE_URL);
    httpMock.expectOne(SIMILAR_URL);
  });

  it('gives up its requests with the page that asked for them', () => {
    service.loadPlace('poi-1');
    service.loadSimilar('poi-1');
    const pending = [httpMock.expectOne(PLACE_URL), httpMock.expectOne(SIMILAR_URL)];

    TestBed.resetTestingModule();

    expect(pending.map((request) => request.cancelled)).toEqual([true, true]);
  });
});
