import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  createEnvironmentInjector,
  EnvironmentInjector,
  ErrorHandler,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { GeolocationService } from '../../../services/geolocation.service';
import { buildCategoryKey, ItaliapediaService } from '../../../services/italiapedia.service';
import { RegionComuneFilter } from './region-comune-filter';

const REGION_ID = 'friuli-venezia-giulia';
const UDINE = {
  id: 'comune-udine',
  name: 'Udine',
  province: 'UD',
  regionId: REGION_ID,
  latitude: 46.07,
  longitude: 13.23,
};

describe('RegionComuneFilter', () => {
  const comuneOfTheUser = signal<string | null>(null);
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    comuneOfTheUser.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: ErrorHandler, useValue: { handleError: () => {} } },
        {
          provide: GeolocationService,
          useValue: {
            comuneName: comuneOfTheUser,
            position: signal(null),
            permissionState: signal('prompt'),
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  /** One visit to the region page, at an address with these query parameters. */
  function visit(query: Record<string, string> = {}) {
    const snapshot = {
      paramMap: convertToParamMap({ regionId: REGION_ID }),
      queryParamMap: convertToParamMap(query),
    };
    const page = createEnvironmentInjector(
      [RegionComuneFilter, { provide: ActivatedRoute, useValue: { snapshot } }],
      TestBed.inject(EnvironmentInjector),
    );
    const filter = page.get(RegionComuneFilter);
    filter.load();
    return { filter, leave: () => page.destroy() };
  }

  function answerComuni(status = 200): void {
    const url = `${environment.apiUrl}comuni`;
    for (const request of httpMock.match((pending) => pending.url === url)) {
      request.flush({ data: [UDINE], total: 1 }, { status, statusText: 'Answer' });
    }
    TestBed.tick();
  }

  it('does not filter on the location again once the user cleared the filter', () => {
    comuneOfTheUser.set(UDINE.name);
    const first = visit();
    answerComuni();
    expect(first.filter.located()).toEqual(UDINE);
    first.filter.select(null);
    first.leave();

    const second = visit();
    TestBed.tick();

    expect(second.filter.selected()).toBeNull();
    expect(second.filter.suggested()).toEqual(UDINE);
  });

  it('keeps the mark of the location when the address brings its comune back', () => {
    comuneOfTheUser.set(UDINE.name);
    const first = visit();
    answerComuni();
    first.leave();

    const second = visit({ comune: 'udine' });
    TestBed.tick();

    expect(second.filter.located()).toEqual(UDINE);
  });

  it('keeps the lists already loaded when the address brings its comune back', () => {
    const first = visit();
    answerComuni();
    first.leave();
    const service = TestBed.inject(ItaliapediaService);
    service.loadCategoryPage(REGION_ID, UDINE.id, 'MUSEUM', 0);

    const second = visit({ comune: 'udine' });
    TestBed.tick();

    expect(second.filter.selected()).toEqual(UDINE);
    const key = buildCategoryKey(REGION_ID, UDINE.id, 'MUSEUM', 'paginated');
    expect(service.categoryStore().has(key)).toBe(true);
  });

  it('names the comune of the address until there is a list to look it up in', () => {
    const { filter } = visit({ comune: 'udine' });
    answerComuni(500);
    expect([filter.wantedName(), filter.selected()]).toEqual(['udine', null]);

    filter.load();
    answerComuni();

    expect([filter.wantedName(), filter.selected()]).toEqual([null, UDINE]);
  });
});
