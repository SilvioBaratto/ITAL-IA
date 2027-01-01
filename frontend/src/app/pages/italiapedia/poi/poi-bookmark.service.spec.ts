import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';

import { PointOfInterest } from '../../../models/poi.model';
import { SavedItemsService } from '../../../services/saved-items.service';
import { ToastService } from '../../../services/toast.service';
import { PoiBookmarkService } from './poi-bookmark.service';

const REGION = 'friuli-venezia-giulia';

const PLACE: PointOfInterest = {
  id: 'poi-1',
  name: 'Trattoria al Faro',
  category: 'BAR',
  comuneId: 'comune-trieste',
  address: 'Via Roma 1, Trieste',
  websiteUrl: 'https://example.com/faro',
  mapsUrl: 'https://maps.example.com/faro',
  imageUrl: 'https://example.com/faro.webp',
  description: 'Cucina di mare',
  createdAt: '2026-01-15T10:00:00Z',
  updatedAt: '2026-01-15T10:00:00Z',
};
/** The place as saved from a chat answer, which guessed another category. */
const STORED = { name: PLACE.name, region: REGION, category: 'PLACE' };

describe('PoiBookmarkService', () => {
  let service: PoiBookmarkService;
  let savedItems: Record<'find' | 'save' | 'unsave' | 'reload', ReturnType<typeof vi.fn>> &
    Record<'loaded' | 'error', ReturnType<typeof signal<boolean>>>;
  let showFailure: ReturnType<typeof vi.fn>;
  let handleError: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    savedItems = {
      find: vi.fn(() => undefined),
      save: vi.fn(() => new Subject()),
      unsave: vi.fn(() => new Subject()),
      reload: vi.fn(),
      loaded: signal(true),
      error: signal(false),
    };
    showFailure = vi.fn();
    handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        PoiBookmarkService,
        { provide: SavedItemsService, useValue: savedItems },
        { provide: ToastService, useValue: { showFailure } },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    service = TestBed.inject(PoiBookmarkService);
  });

  it('asks the list about the name in the region, whatever the category', () => {
    savedItems.find.mockReturnValue(STORED);

    expect(service.isSaved(PLACE, REGION)).toBe(true);
    expect(savedItems.find).toHaveBeenCalledWith(PLACE.name, REGION);
  });

  it('saves the place with everything its page knows', () => {
    service.toggle(PLACE, REGION);

    expect(savedItems.save).toHaveBeenCalledWith({
      name: PLACE.name,
      category: 'RESTAURANT',
      region: REGION,
      description: PLACE.description,
      address: PLACE.address,
      mapsUrl: PLACE.mapsUrl,
      website: PLACE.websiteUrl,
      imageUrl: PLACE.imageUrl,
    });
  });

  it.each([null, '   '])(
    'describes a place that has no description (%j) by its name',
    (description) => {
      const bare = { ...PLACE, description, address: null, mapsUrl: null };

      service.toggle({ ...bare, websiteUrl: null, imageUrl: null }, REGION);

      expect(savedItems.save.mock.calls[0][0]).toEqual({
        name: PLACE.name,
        category: 'RESTAURANT',
        region: REGION,
        description: PLACE.name,
      });
      expect(handleError).not.toHaveBeenCalled();
    },
  );

  it('leaves out the addresses the API would refuse, and reports them', () => {
    service.toggle({ ...PLACE, websiteUrl: 'www.faro.it', imageUrl: '/faro.webp' }, REGION);

    const request = savedItems.save.mock.calls[0][0];
    expect(request.website).toBeUndefined();
    expect(request.imageUrl).toBeUndefined();
    expect(request.mapsUrl).toBe(PLACE.mapsUrl);
    expect(handleError).toHaveBeenCalledTimes(2);
  });

  it('removes a place that is saved, under the category it was saved with', () => {
    savedItems.find.mockReturnValue(STORED);

    service.toggle(PLACE, REGION);

    expect(savedItems.unsave).toHaveBeenCalledWith(PLACE.name, REGION, 'PLACE');
    expect(savedItems.save).not.toHaveBeenCalled();
  });

  it.each([
    ['tries the load again after it failed', true, 1],
    ['waits while the load is under way', false, 0],
  ])('changes nothing before the saved places are known, and %s', (_, failed, reloads) => {
    savedItems.loaded.set(false);
    savedItems.error.set(failed);

    service.toggle(PLACE, REGION);

    expect(savedItems.save).not.toHaveBeenCalled();
    expect(savedItems.unsave).not.toHaveBeenCalled();
    expect(savedItems.reload).toHaveBeenCalledTimes(reloads);
  });

  it('takes no press while the change before it is unanswered', () => {
    const answer = new Subject<void>();
    savedItems.find.mockReturnValue(STORED);
    savedItems.unsave.mockReturnValue(answer);
    service.toggle(PLACE, REGION);

    service.toggle(PLACE, REGION);

    expect(savedItems.unsave).toHaveBeenCalledTimes(1);
    answer.complete();
    service.toggle(PLACE, REGION);
    expect(savedItems.unsave).toHaveBeenCalledTimes(2);
  });

  it.each([
    [undefined, 'save', `Impossibile salvare "${PLACE.name}"`],
    [STORED, 'unsave', `Impossibile rimuovere "${PLACE.name}" dai salvati`],
  ] as const)('reports a failed change (listed: %j)', (listed, change, message) => {
    const failure = new Error('offline');
    savedItems.find.mockReturnValue(listed);
    savedItems[change].mockReturnValue(throwError(() => failure));

    service.toggle(PLACE, REGION);
    service.toggle(PLACE, REGION);

    expect(showFailure).toHaveBeenCalledWith(message);
    expect(handleError).toHaveBeenCalledWith(failure);
    expect(savedItems[change]).toHaveBeenCalledTimes(2);
  });
});
