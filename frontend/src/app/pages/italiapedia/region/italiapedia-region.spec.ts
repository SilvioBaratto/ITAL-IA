import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { ItaliapediaService } from '../../../services/italiapedia.service';
import { ItaliapediaRegionComponent } from './italiapedia-region';

const REGION_ID = 'friuli-venezia-giulia';
const PLACES_URL = `${environment.apiUrl}poi`;

describe('ItaliapediaRegionComponent', () => {
  it('asks again for no list that it already has', async () => {
    const snapshot = {
      paramMap: convertToParamMap({ regionId: REGION_ID }),
      queryParamMap: convertToParamMap({ category: 'MUSEUM' }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot } },
      ],
    });
    TestBed.overrideComponent(ItaliapediaRegionComponent, { set: { template: '', imports: [] } });
    const httpMock = TestBed.inject(HttpTestingController);
    const listRequest = (request: { url: string }) => request.url === PLACES_URL;
    TestBed.inject(ItaliapediaService).loadCategoryPage(REGION_ID, null, 'MUSEUM', 0);
    httpMock.expectOne(listRequest).flush({ data: [], total: 0 });

    const fixture = TestBed.createComponent(ItaliapediaRegionComponent);
    await fixture.whenStable();

    httpMock.expectNone(listRequest);
  });
});
