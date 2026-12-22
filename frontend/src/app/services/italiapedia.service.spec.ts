import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../environments/environment';
import { PoiStatItem } from '../models/poi.model';
import { ItaliapediaService } from './italiapedia.service';

const STATS_ENDPOINT = `${environment.apiUrl}poi/stats`;
const FRIULI_ID = 'friuli-venezia-giulia';
const STATS: PoiStatItem[] = [{ category: 'RESTAURANT', count: 3 }];
const SERVER_ERROR = { status: 500, statusText: 'Server Error' };

describe('ItaliapediaService stats', () => {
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

  const pendingRequest = () => httpMock.expectOne((request) => request.url === STATS_ENDPOINT);

  it('says that the numbers failed, and reports why', () => {
    service.fetchStats(FRIULI_ID);

    pendingRequest().flush(null, SERVER_ERROR);

    expect(service.statsError()).toBe(true);
    expect(service.statsLoading()).toBe(false);
    expect(reportedErrors).toEqual([expect.objectContaining({ status: SERVER_ERROR.status })]);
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
});
