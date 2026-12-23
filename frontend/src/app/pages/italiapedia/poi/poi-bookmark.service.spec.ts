import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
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
  imageUrl: '/faro.webp',
  description: 'Cucina di mare',
  createdAt: '2026-01-15T10:00:00Z',
  updatedAt: '2026-01-15T10:00:00Z',
};

describe('PoiBookmarkService', () => {
  let service: PoiBookmarkService;
  let savedItems: Record<'isSaved' | 'save' | 'unsave', ReturnType<typeof vi.fn>>;
  let showFailure: ReturnType<typeof vi.fn>;
  let handleError: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    savedItems = { isSaved: vi.fn(() => false), save: vi.fn(), unsave: vi.fn() };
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

  it('asks the list under the category that saved places are filed in', () => {
    service.isSaved(PLACE, REGION);

    expect(savedItems.isSaved).toHaveBeenCalledWith(PLACE.name, REGION, 'RESTAURANT');
  });

  it('saves the place with everything its page knows', () => {
    savedItems.save.mockReturnValue(new Subject());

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

  it('leaves out what the place does not have', () => {
    savedItems.save.mockReturnValue(new Subject());
    const bare = { ...PLACE, description: null, address: null, mapsUrl: null };

    service.toggle({ ...bare, websiteUrl: null, imageUrl: null }, REGION);

    expect(savedItems.save.mock.calls[0][0]).toEqual({
      name: PLACE.name,
      category: 'RESTAURANT',
      region: REGION,
      description: '',
    });
  });

  it('removes a place that is saved', () => {
    savedItems.isSaved.mockReturnValue(true);
    savedItems.unsave.mockReturnValue(new Subject());

    service.toggle(PLACE, REGION);

    expect(savedItems.unsave).toHaveBeenCalledWith(PLACE.name, REGION, 'RESTAURANT');
    expect(savedItems.save).not.toHaveBeenCalled();
  });

  it('takes no press while the change before it is unanswered', () => {
    const answer = new Subject<void>();
    savedItems.isSaved.mockReturnValue(true);
    savedItems.unsave.mockReturnValue(answer);
    service.toggle(PLACE, REGION);

    service.toggle(PLACE, REGION);

    expect(savedItems.unsave).toHaveBeenCalledTimes(1);
    answer.complete();
    service.toggle(PLACE, REGION);
    expect(savedItems.unsave).toHaveBeenCalledTimes(2);
  });

  it.each([
    [false, 'save', `Impossibile salvare "${PLACE.name}"`],
    [true, 'unsave', `Impossibile rimuovere "${PLACE.name}" dai salvati`],
  ] as const)('reports a failed change of a saved=%s place', (saved, change, message) => {
    const failure = new Error('offline');
    savedItems.isSaved.mockReturnValue(saved);
    savedItems[change].mockReturnValue(throwError(() => failure));

    service.toggle(PLACE, REGION);
    service.toggle(PLACE, REGION);

    expect(showFailure).toHaveBeenCalledWith(message);
    expect(handleError).toHaveBeenCalledWith(failure);
    expect(savedItems[change]).toHaveBeenCalledTimes(2);
  });
});
