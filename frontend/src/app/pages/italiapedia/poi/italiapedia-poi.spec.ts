import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { PointOfInterest } from '../../../models/poi.model';
import { ChatActionsService } from '../../../services/chat-actions.service';
import { RegionService } from '../../../services/region.service';
import { ItaliapediaPoiComponent } from './italiapedia-poi';

const PLACE: PointOfInterest = {
  id: 'poi-1',
  name: 'Trattoria al Faro',
  category: 'RESTAURANT',
  comuneId: 'comune-trieste',
  comune: {
    id: 'comune-trieste',
    name: 'Trieste',
    province: 'TS',
    regionId: 'friuli-venezia-giulia',
  },
  address: null,
  websiteUrl: null,
  mapsUrl: null,
  imageUrl: null,
  description: null,
  createdAt: '2026-01-15T10:00:00Z',
  updatedAt: '2026-01-15T10:00:00Z',
};

describe('ItaliapediaPoiComponent', () => {
  const navigate = vi.fn().mockResolvedValue(true);

  /** The page as opened at an address with these path parameters, without its template. */
  function open(params: Record<string, string>): ComponentFixture<ItaliapediaPoiComponent> {
    const route = { snapshot: { paramMap: convertToParamMap(params) } };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
      ],
    });
    TestBed.overrideComponent(ItaliapediaPoiComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(ItaliapediaPoiComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('leads back to the landing page from an address that names no place', () => {
    open({});

    expect(navigate).toHaveBeenCalledWith(['/italiapedia'], { replaceUrl: true });
    TestBed.inject(HttpTestingController).expectNone((request) => request.url.includes('poi'));
  });

  it('asks the chat about the region of the place, whatever the address says', async () => {
    const fixture = open({ regionId: 'veneto', poiId: PLACE.id });
    const regionService = TestBed.inject(RegionService);
    regionService.selectRegion('veneto');
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne(`${environment.apiUrl}poi/${PLACE.id}`).flush(PLACE);
    await fixture.whenStable();

    fixture.componentInstance['openInChat']();

    expect(regionService.selectedRegion().id).toBe('friuli-venezia-giulia');
    expect(TestBed.inject(ChatActionsService).draft()).toBe(
      'Parlami di Trattoria al Faro a Trieste',
    );
    expect(navigate).toHaveBeenCalledWith(['/']);
  });
});
