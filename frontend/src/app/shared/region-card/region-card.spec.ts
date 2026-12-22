import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Region } from '../../models/region.model';
import { RegionCardComponent, RegionCardStats } from './region-card';

const FRIULI: Region = {
  id: 'friuli-venezia-giulia',
  name: 'Friuli Venezia Giulia',
  group: 'nord',
  hasKB: true,
};

describe('RegionCardComponent', () => {
  async function render(region: Region, stats: RegionCardStats = {}): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(RegionCardComponent);
    fixture.componentRef.setInput('region', region);
    fixture.componentRef.setInput('stats', stats);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  it('says how many places a region has, in the link name and on the card', async () => {
    const card = await render(FRIULI, { poiCount: 14 });

    const link = card.querySelector('a')!;
    expect(link.getAttribute('aria-label')).toBe('Friuli Venezia Giulia — 14 luoghi');
    expect(link.textContent).toContain('14 luoghi');
  });

  it('counts no places for a region without content', async () => {
    const card = await render({ ...FRIULI, hasKB: false }, { poiCount: 14 });

    expect(card.textContent).not.toContain('luoghi');
  });

  it('asks for no photo of a region it has none for', async () => {
    const card = await render({ ...FRIULI, id: 'atlantide', name: 'Atlantide' });

    expect(card.querySelector('img')).toBeNull();
    expect(card.querySelector('a')!.textContent).toContain('Atlantide');
  });
});
