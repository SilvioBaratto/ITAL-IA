import {
  createEnvironmentInjector,
  EnvironmentInjector,
  ErrorHandler,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';

import { SavedItem } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { BookmarkTarget, ChatBookmarksService } from './chat-bookmarks.service';

const REGION = 'friuli-venezia-giulia';
const NAME = 'Cantina Rossi';
const URL = 'https://example.com/cantina';
const NAME_LIMIT = 500;
const URL_LIMIT = 1000;
const STREET_LIMIT = 500;
const LINK: BookmarkTarget = { kind: 'link', name: NAME, url: URL };
const SAVE_REQUEST = {
  name: NAME,
  category: 'WINE',
  region: REGION,
  description: NAME,
  website: URL,
};
/** What the list holds about the place, richer than what an answer says of it. */
const STORED: SavedItem = {
  id: 'saved-1',
  userId: 'u1',
  name: NAME,
  category: 'RESTAURANT',
  region: REGION,
  description: 'Vini del Collio',
  address: 'Via Roma 1',
  mapsUrl: 'https://maps.example.com/cantina',
  website: URL,
  imageUrl: 'https://example.com/cantina.webp',
  savedAt: '2026-03-02T18:30:00Z',
};

const mapOf = (address: string): BookmarkTarget => ({
  kind: 'map',
  name: NAME,
  url: URL,
  richContent: {
    images: [],
    links: [],
    map_links: [{ place_name: NAME, address, maps_url: URL }],
    tables: [],
    sources: [],
    item_categories: [],
  },
});

/** A request that counts how often it was really sent, and answers only when told to. */
function fakeRequest() {
  const response = new Subject<unknown>();
  let timesSent = 0;
  return {
    request$: new Observable((subscriber) => {
      timesSent++;
      return response.subscribe(subscriber);
    }),
    timesSent: () => timesSent,
    succeed: () => {
      response.next({});
      response.complete();
    },
    fail: () => response.error(new Error('HTTP 500')),
  };
}

describe('ChatBookmarksService', () => {
  let service: ChatBookmarksService;
  let saving: ReturnType<typeof fakeRequest>;
  let removing: ReturnType<typeof fakeRequest>;
  let savedItems: Record<
    'find' | 'save' | 'restore' | 'unsave' | 'reload',
    ReturnType<typeof vi.fn>
  > &
    Record<'loaded' | 'error', ReturnType<typeof signal<boolean>>>;
  let toast: Record<'show' | 'showFailure', ReturnType<typeof vi.fn>>;
  let handleError: ReturnType<typeof vi.fn>;

  const pressUndo = () => (toast.show.mock.lastCall![1] as () => void)();
  const offeredUndo = () => toast.show.mock.lastCall![1] as () => void;

  beforeEach(() => {
    saving = fakeRequest();
    removing = fakeRequest();
    savedItems = {
      find: vi.fn(() => undefined),
      save: vi.fn(() => saving.request$),
      restore: vi.fn(() => saving.request$),
      unsave: vi.fn(() => removing.request$),
      reload: vi.fn(),
      loaded: signal(true),
      error: signal(false),
    };
    toast = { show: vi.fn(), showFailure: vi.fn() };
    handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: SavedItemsService, useValue: savedItems },
        { provide: RegionService, useValue: { selectedRegion: signal({ id: REGION }) } },
        { provide: ToastService, useValue: toast },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    service = TestBed.inject(ChatBookmarksService);
  });

  it('categorises a cantina as WINE', () => {
    expect(service.categoryOf('Cantina Rossi')).toBe('WINE');
  });

  it.each([
    ['Osteria al Ponte', 'RESTAURANT'],
    ['Bar Tergeste', 'RESTAURANT'],
    ['Museo Revoltella', 'MUSEUM'],
    ['Sagra delle Rose', 'EVENT'],
    ['Enoteca di Cormòns', 'WINE'],
    ['La strada del vino', 'WINE'],
    ['Escursione in Val Rosandra', 'EXPERIENCE'],
    ['Tour del centro', 'EXPERIENCE'],
    ['Castello di Miramare', 'PLACE'],
    ['Lago di Barcis', 'PLACE'],
    ['Barcola', 'PLACE'],
    ['Villa Savino', 'PLACE'],
    ['Torre di Tourcoing', 'PLACE'],
  ])('files "%s" under %s by its name', (name, category) => {
    expect(service.categoryOf(name)).toBe(category);
  });

  it('prefers the category the answer gave, whatever the capitals', () => {
    const richContent = {
      images: [],
      links: [],
      map_links: [],
      tables: [],
      sources: [],
      item_categories: [{ name: 'CANTINA ROSSI', category: 'RESTAURANT' as const }],
    };

    expect(service.categoryOf('Cantina Rossi', richContent)).toBe('RESTAURANT');
  });

  it('asks the saved list about the selected region, whatever the category', () => {
    savedItems.find.mockReturnValue(STORED);

    expect(service.isSaved(NAME)).toBe(true);
    expect(savedItems.find).toHaveBeenCalledWith(NAME, REGION);
  });

  it.each([
    ['image', 'imageUrl'],
    ['link', 'website'],
    ['map', 'mapsUrl'],
  ] as const)('saves the address of an %s as its %s', (kind, field) => {
    service.toggle({ kind, name: NAME, url: URL });

    expect(savedItems.save).toHaveBeenCalledWith({
      ...SAVE_REQUEST,
      website: undefined,
      [field]: URL,
    });
    expect(saving.timesSent()).toBe(1);
  });

  it.each([
    ['as the answer gives it', 'Via Roma 1', 'Via Roma 1'],
    ['cut to what the API takes', 'a'.repeat(STREET_LIMIT + 1), 'a'.repeat(STREET_LIMIT)],
    ['left out when empty', '', undefined],
  ])('saves the street address of a place on a map %s', (_, address, sent) => {
    service.toggle(mapOf(address));

    expect(savedItems.save.mock.lastCall![0].address).toBe(sent);
  });

  it.each([
    ['a longer name is cut', 'a'.repeat(NAME_LIMIT + 100), 'a'.repeat(NAME_LIMIT)],
    ['the cut halves no character', `${'a'.repeat(NAME_LIMIT - 1)}🍷`, 'a'.repeat(NAME_LIMIT - 1)],
  ])('saves a name the API takes: %s', (_, name, sent) => {
    service.toggle({ ...LINK, name });

    expect(savedItems.save.mock.lastCall![0]).toMatchObject({ name: sent, description: sent });
  });

  it('finds a long name again under what it was saved as', () => {
    service.isSaved('a'.repeat(NAME_LIMIT + 100));

    expect(savedItems.find).toHaveBeenCalledWith('a'.repeat(NAME_LIMIT), REGION);
  });

  it('keeps an address of the longest length the API takes', () => {
    const url = `${URL}/${'a'.repeat(URL_LIMIT - URL.length - 1)}`;

    service.toggle({ ...LINK, url });

    expect(savedItems.save).toHaveBeenCalledWith({ ...SAVE_REQUEST, website: url });
    expect(handleError).not.toHaveBeenCalled();
  });

  it.each([
    ['one too long', `${URL}/${'a'.repeat(URL_LIMIT - URL.length)}`],
    ['one within the app', '/cantina'],
    ['one without its slashes', 'https:example.com'],
  ])('saves without an address the API would refuse, and reports it: %s', (_, url) => {
    service.toggle({ ...LINK, url });

    const request = savedItems.save.mock.lastCall![0] as Record<string, unknown>;
    expect(request).toMatchObject({ name: NAME, description: NAME });
    expect(request['website']).toBeUndefined();
    expect(handleError).toHaveBeenCalledExactlyOnceWith(
      new Error('Bookmark saved without its address: the API would refuse it'),
    );
  });

  it('says what it saved and offers to take it back', () => {
    service.toggle(LINK);
    saving.succeed();

    pressUndo();

    expect(toast.show.mock.calls[0][0]).toBe('Aggiunto ai salvati');
    expect(savedItems.unsave).toHaveBeenCalledWith(NAME, REGION, 'WINE');
    expect(removing.timesSent()).toBe(1);
  });

  it('removes what is saved, under its own category, and offers to put it back whole', () => {
    savedItems.find.mockReturnValue(STORED);

    service.toggle(LINK);
    removing.succeed();
    pressUndo();

    expect(toast.show.mock.calls[0][0]).toBe('Rimosso dai salvati');
    expect(savedItems.unsave).toHaveBeenCalledWith(NAME, REGION, 'RESTAURANT');
    expect(removing.timesSent()).toBe(1);
    expect(savedItems.restore).toHaveBeenCalledWith(STORED);
    expect(saving.timesSent()).toBe(1);
  });

  it('ignores a second press until the server has answered', () => {
    service.toggle(LINK);
    service.toggle(LINK);

    expect(savedItems.save).toHaveBeenCalledTimes(1);
    expect(toast.show).toHaveBeenCalledTimes(1);

    saving.succeed();
    savedItems.find.mockReturnValue(STORED);
    service.toggle(LINK);

    expect(removing.timesSent()).toBe(1);
  });

  it('asks for an undo at once, the saved list keeping the two requests in order', () => {
    service.toggle(LINK);

    pressUndo();

    expect(savedItems.unsave).toHaveBeenCalledWith(NAME, REGION, 'WINE');
  });

  it('keeps ignoring presses while an undo is on its way', () => {
    service.toggle(LINK);
    pressUndo();
    saving.succeed();

    service.toggle(LINK);

    expect(savedItems.save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['tries the load again after it failed', true, 1],
    ['waits while the load is under way', false, 0],
  ])('changes nothing before the saved places are known, and %s', (_, failed, reloads) => {
    savedItems.loaded.set(false);
    savedItems.error.set(failed);

    service.toggle(LINK);

    expect(savedItems.save).not.toHaveBeenCalled();
    expect(toast.show).not.toHaveBeenCalled();
    expect(savedItems.reload).toHaveBeenCalledTimes(reloads);
    expect(service.ready()).toBe(false);
  });

  it('reports a failed save and withdraws its undo', () => {
    service.toggle(LINK);

    saving.fail();

    expect(toast.showFailure).toHaveBeenCalledWith(
      `Impossibile salvare "${NAME}"`,
      offeredUndo(),
      undefined,
    );
    expect(handleError).toHaveBeenCalled();
  });

  it('reports a failed removal and withdraws its undo', () => {
    savedItems.find.mockReturnValue(STORED);
    service.toggle(LINK);

    removing.fail();

    expect(toast.showFailure).toHaveBeenCalledWith(
      `Impossibile rimuovere "${NAME}" dai salvati`,
      offeredUndo(),
      undefined,
    );
    expect(handleError).toHaveBeenCalled();
  });

  it('reports an undo of a save that fails', () => {
    service.toggle(LINK);
    saving.succeed();

    pressUndo();
    removing.fail();

    expect(toast.showFailure.mock.calls[0][0]).toBe(`Impossibile rimuovere "${NAME}" dai salvati`);
    expect(handleError).toHaveBeenCalled();
  });

  it('offers to retry a restore that fails', () => {
    savedItems.find.mockReturnValue(STORED);
    service.toggle(LINK);
    removing.succeed();
    pressUndo();

    saving.fail();
    const [message, , retry] = toast.showFailure.mock.calls[0];
    saving = fakeRequest();
    (retry as () => void)();

    expect(message).toBe(`Impossibile ripristinare "${NAME}"`);
    expect(savedItems.restore).toHaveBeenCalledTimes(2);
    expect(saving.timesSent()).toBe(1);
  });

  it('still undoes after the page that pressed the bookmark is gone', () => {
    // Provided on the page as the worst case: even then its end must not take the undo with it.
    const page = createEnvironmentInjector(
      [ChatBookmarksService],
      TestBed.inject(EnvironmentInjector),
    );
    page.get(ChatBookmarksService).toggle(LINK);
    saving.succeed();
    page.destroy();

    pressUndo();

    expect(removing.timesSent()).toBe(1);
  });
});
