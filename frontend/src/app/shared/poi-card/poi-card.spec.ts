import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PointOfInterest } from '../../models/poi.model';
import { PoiCardComponent } from './poi-card';

const BARE_PLACE: PointOfInterest = {
  id: 'poi-1',
  name: 'Castello di Miramare',
  category: 'MUSEUM',
  comuneId: 'comune-trieste',
  address: null,
  websiteUrl: null,
  mapsUrl: null,
  imageUrl: null,
  description: null,
  createdAt: '2026-01-15T10:00:00Z',
  updatedAt: '2026-01-15T10:00:00Z',
};

const TRIESTE = {
  id: 'comune-trieste',
  name: 'Trieste',
  province: '',
  regionId: 'friuli-venezia-giulia',
};

describe('PoiCardComponent', () => {
  async function render(poi: PointOfInterest): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(PoiCardComponent);
    fixture.componentRef.setInput('poi', poi);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  it('shows only the name of a place that has nothing else to say', async () => {
    const card = await render(BARE_PLACE);

    expect(card.textContent!.trim()).toBe('Castello di Miramare');
    // The comune badge is the only icon, and an empty badge would show nothing but it.
    expect(card.querySelector('svg')).toBeNull();
  });

  it('names its link by place and comune, and leaves the rest to its description', async () => {
    const card = await render({
      ...BARE_PLACE,
      comune: TRIESTE,
      address: 'Viale Miramare',
      description: 'Un castello sul mare',
    });
    const link = card.querySelector('a')!;
    const textOf = (attribute: string) =>
      link
        .getAttribute(attribute)!
        .split(' ')
        .map((id) => card.querySelector(`#${id}`)!.textContent!.trim());

    expect(textOf('aria-labelledby')).toEqual(['Castello di Miramare', 'Trieste']);
    expect(textOf('aria-describedby')).toEqual(['Viale Miramare', 'Un castello sul mare']);
  });

  it('names a comune without a province on its own, linking into its region', async () => {
    const card = await render({ ...BARE_PLACE, comune: TRIESTE });

    expect(card.textContent).toContain('Trieste');
    expect(card.textContent).not.toContain('(');
    expect(card.querySelector('a')!.getAttribute('href')).toBe(
      '/italiapedia/friuli-venezia-giulia/poi-1',
    );
  });
});
