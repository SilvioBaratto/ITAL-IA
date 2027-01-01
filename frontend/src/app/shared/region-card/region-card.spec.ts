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
  async function render(
    region: Region,
    stats: RegionCardStats = {},
    inputs: { priority?: boolean } = {},
  ): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(RegionCardComponent);
    fixture.componentRef.setInput('region', region);
    fixture.componentRef.setInput('stats', stats);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  it('counts a single place in the singular, on the card and in the name of its link', async () => {
    const card = await render(FRIULI, { poiCount: 1 });

    expect(card.querySelector('.region-count')!.textContent).toBe('1 luogo');
    expect(card.querySelector('a')!.getAttribute('aria-label')).toBe(
      'Friuli Venezia Giulia — 1 luogo',
    );
  });

  it('leaves its photo to load when it comes near the screen', async () => {
    const card = await render(FRIULI);

    expect(card.querySelector('img')!.getAttribute('loading')).toBe('lazy');
  });

  it('fetches its photo first when it is given priority', async () => {
    const card = await render(FRIULI, {}, { priority: true });

    const photo = card.querySelector('img')!;
    expect(photo.getAttribute('loading')).toBe('eager');
    expect(photo.getAttribute('fetchpriority')).toBe('high');
  });

  it('lets neither its link nor its photo be dragged away', async () => {
    const card = await render(FRIULI);

    expect(card.querySelector('a')!.getAttribute('draggable')).toBe('false');
    expect(card.querySelector('img')!.getAttribute('draggable')).toBe('false');
  });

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
