import {
  createEnvironmentInjector,
  EnvironmentInjector,
  ErrorHandler,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';

import { RegionService } from '../../services/region.service';
import { SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { BookmarkTarget, ChatBookmarksService } from './chat-bookmarks.service';

const REGION = 'friuli-venezia-giulia';
const NAME = 'Cantina Rossi';
const URL = 'https://example.com/cantina';
const NAME_LIMIT = 500;
const URL_LIMIT = 1000;
const LINK: BookmarkTarget = { kind: 'link', name: NAME, url: URL };
const SAVE_REQUEST = {
  name: NAME,
  category: 'WINE',
  region: REGION,
  description: NAME,
  imageUrl: undefined,
  mapsUrl: undefined,
  website: URL,
};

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
  let savedItems: Record<'isSaved' | 'save' | 'restore' | 'unsave', ReturnType<typeof vi.fn>>;
  let toast: Record<'show' | 'showFailure', ReturnType<typeof vi.fn>>;
  let handleError: ReturnType<typeof vi.fn>;

  const pressUndo = () => (toast.show.mock.lastCall![1] as () => void)();
  const offeredUndo = () => toast.show.mock.lastCall![1] as () => void;

  beforeEach(() => {
    saving = fakeRequest();
    removing = fakeRequest();
    savedItems = {
      isSaved: vi.fn(() => false),
      save: vi.fn(() => saving.request$),
      restore: vi.fn(() => saving.request$),
      unsave: vi.fn(() => removing.request$),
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
    ['Museo Revoltella', 'MUSEUM'],
    ['Sagra delle Rose', 'EVENT'],
    ['Enoteca di Cormòns', 'WINE'],
    ['Escursione in Val Rosandra', 'EXPERIENCE'],
    ['Castello di Miramare', 'PLACE'],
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

  it('asks the saved list about the selected region', () => {
    savedItems.isSaved.mockReturnValue(true);

    expect(service.isSaved(NAME, 'WINE')).toBe(true);
    expect(savedItems.isSaved).toHaveBeenCalledWith(NAME, REGION, 'WINE');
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
    ['a longer name is cut', 'a'.repeat(NAME_LIMIT + 100), 'a'.repeat(NAME_LIMIT)],
    ['the cut halves no character', `${'a'.repeat(NAME_LIMIT - 1)}🍷`, 'a'.repeat(NAME_LIMIT - 1)],
  ])('saves a name the API takes: %s', (_, name, sent) => {
    service.toggle({ ...LINK, name });

    expect(savedItems.save.mock.lastCall![0]).toMatchObject({ name: sent, description: sent });
  });

  it('finds a long name again under what it was saved as', () => {
    service.isSaved('a'.repeat(NAME_LIMIT + 100), 'PLACE');

    expect(savedItems.isSaved).toHaveBeenCalledWith('a'.repeat(NAME_LIMIT), REGION, 'PLACE');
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

    expect(toast.show.mock.calls[0][0]).toBe('Salvato nei preferiti');
    expect(savedItems.unsave).toHaveBeenCalledWith(NAME, REGION, 'WINE');
    expect(removing.timesSent()).toBe(1);
  });

  it('removes what is saved and offers to put it back as it was', () => {
    savedItems.isSaved.mockReturnValue(true);

    service.toggle(LINK);
    removing.succeed();
    pressUndo();

    expect(toast.show.mock.calls[0][0]).toBe('Rimosso dai preferiti');
    expect(savedItems.unsave).toHaveBeenCalledWith(NAME, REGION, 'WINE');
    expect(removing.timesSent()).toBe(1);
    expect(savedItems.restore).toHaveBeenCalledWith(SAVE_REQUEST);
    expect(saving.timesSent()).toBe(1);
  });

  it('ignores a second press until the server has answered', () => {
    service.toggle(LINK);
    service.toggle(LINK);

    expect(savedItems.save).toHaveBeenCalledTimes(1);
    expect(toast.show).toHaveBeenCalledTimes(1);

    saving.succeed();
    savedItems.isSaved.mockReturnValue(true);
    service.toggle(LINK);

    expect(removing.timesSent()).toBe(1);
  });

  it('holds an undo until the server has answered', () => {
    service.toggle(LINK);

    pressUndo();

    expect(savedItems.unsave).not.toHaveBeenCalled();
    saving.succeed();
    expect(removing.timesSent()).toBe(1);
  });

  it('keeps ignoring presses while a held undo is on its way', () => {
    service.toggle(LINK);
    pressUndo();
    saving.succeed();

    service.toggle(LINK);

    expect(savedItems.save).toHaveBeenCalledTimes(1);
  });

  it('has nothing to undo when the change itself fails', () => {
    service.toggle(LINK);
    pressUndo();

    saving.fail();

    expect(savedItems.unsave).not.toHaveBeenCalled();
  });

  it('reports a failed save and withdraws its undo', () => {
    service.toggle(LINK);

    saving.fail();

    expect(toast.showFailure).toHaveBeenCalledWith(`Impossibile salvare "${NAME}"`, offeredUndo());
    expect(handleError).toHaveBeenCalled();
  });

  it('reports a failed removal and withdraws its undo', () => {
    savedItems.isSaved.mockReturnValue(true);
    service.toggle(LINK);

    removing.fail();

    expect(toast.showFailure).toHaveBeenCalledWith(
      `Impossibile rimuovere "${NAME}" dai preferiti`,
      offeredUndo(),
    );
    expect(handleError).toHaveBeenCalled();
  });

  it.each([
    [false, `Impossibile rimuovere "${NAME}" dai preferiti`],
    [true, `Impossibile ripristinare "${NAME}"`],
  ])('reports an undo that fails, after a change from saved=%s', (wasSaved, failure) => {
    savedItems.isSaved.mockReturnValue(wasSaved);
    service.toggle(LINK);
    (wasSaved ? removing : saving).succeed();

    pressUndo();
    (wasSaved ? saving : removing).fail();

    expect(toast.showFailure.mock.calls[0][0]).toBe(failure);
    expect(handleError).toHaveBeenCalled();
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
