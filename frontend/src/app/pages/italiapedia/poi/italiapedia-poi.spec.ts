import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';

import { ItaliapediaPoiComponent } from './italiapedia-poi';

describe('ItaliapediaPoiComponent', () => {
  it('leads back to the landing page from an address that names no place', () => {
    const navigate = vi.fn().mockResolvedValue(true);
    const route = { snapshot: { paramMap: convertToParamMap({}) } };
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

    TestBed.createComponent(ItaliapediaPoiComponent).detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/italiapedia']);
    TestBed.inject(HttpTestingController).expectNone((request) => request.url.includes('poi'));
  });
});
