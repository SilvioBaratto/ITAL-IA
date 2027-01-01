import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { RegionService } from '../../../services/region.service';
import { ItaliapediaLandingComponent } from './italiapedia-landing';

const STATS_ENDPOINT = `${environment.apiUrl}poi/stats`;

describe('ItaliapediaLandingComponent', () => {
  it('asks for the numbers of the region it features, also once that is another one', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    TestBed.overrideComponent(ItaliapediaLandingComponent, {
      set: { template: '', imports: [] },
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const askedRegion = () =>
      httpMock
        .expectOne((request) => request.url === STATS_ENDPOINT)
        .request.params.get('regionId');
    const fixture = TestBed.createComponent(ItaliapediaLandingComponent);
    await fixture.whenStable();
    expect(askedRegion()).toBe('friuli-venezia-giulia');

    TestBed.inject(RegionService).regions.set([
      { id: 'emilia-romagna', name: 'Emilia-Romagna', group: 'nord', hasKB: true },
    ]);
    await fixture.whenStable();

    expect(askedRegion()).toBe('emilia-romagna');
  });
});
