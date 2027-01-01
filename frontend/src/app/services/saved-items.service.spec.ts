import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  PaginatedSavedItemsResponse,
  SavedItem,
  SaveItemRequest,
} from '../models/saved-item.model';
import { AuthService } from './auth.service';
import { isSendableAddress, SavedItemsService } from './saved-items.service';

const ENDPOINT = `${environment.apiUrl}saved-items`;
const FRIULI = 'friuli-venezia-giulia';
const USER = 'u1';
const OTHER_USER = 'u2';
const OLDER = '2026-03-02T18:30:00Z';
const NEWER = '2026-04-10T09:15:00Z';
const ADDRESS_LIMIT = 1000;
const NOT_FOUND = { status: 404, statusText: 'Not Found' };
const FAILURE = { status: 500, statusText: 'Server Error' };

const REQUEST: SaveItemRequest = {
  name: 'Item',
  category: 'RESTAURANT',
  region: FRIULI,
  description: 'Desc',
};

function makeItem(id: string, overrides: Partial<SavedItem> = {}): SavedItem {
  return {
    id,
    userId: USER,
    name: 'Item',
    category: 'RESTAURANT',
    region: FRIULI,
    description: 'Desc',
    address: null,
    mapsUrl: null,
    website: null,
    imageUrl: null,
    savedAt: OLDER,
    ...overrides,
  };
}

function pageOf(data: SavedItem[], total = data.length): PaginatedSavedItemsResponse {
  return { data, total, limit: 100, offset: 0 };
}

/** What a request came to, read after the server has been answered. */
function follow(change: Observable<void>) {
  const outcome = { completed: false, failed: false };
  change.subscribe({
    complete: () => (outcome.completed = true),
    error: () => (outcome.failed = true),
  });
  return outcome;
}

describe('SavedItemsService', () => {
  let service: SavedItemsService;
  let httpMock: HttpTestingController;
  let user: ReturnType<typeof signal<{ id: string } | null>>;

  function setup(signedIn: { id: string } | null = { id: USER }): void {
    user = signal(signedIn);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: user } },
      ],
    });

    service = TestBed.inject(SavedItemsService);
    httpMock = TestBed.inject(HttpTestingController);
    TestBed.tick();
  }

  const listRequest = () => httpMock.expectOne((request) => request.url === ENDPOINT);
  const posted = () => httpMock.expectOne({ method: 'POST', url: ENDPOINT });
  const deleted = (id: string) =>
    httpMock.expectOne({ method: 'DELETE', url: `${ENDPOINT}/${id}` });
  const listedIds = () => service.savedItems().map(({ id }) => id);
  const refuse = (request: TestRequest) => request.flush(null, FAILURE);

  function load(items: SavedItem[] = []): void {
    setup();
    listRequest().flush(pageOf(items));
  }

  const remove = () => follow(service.unsave('Item', FRIULI, 'RESTAURANT'));

  afterEach(() => {
    httpMock?.verify();
  });

  describe('loading the list', () => {
    it('asks for every place, without a region or a category', () => {
      setup();

      const request = listRequest();

      expect(request.request.params.keys().sort()).toEqual(['limit', 'offset']);
      expect(request.request.params.get('limit')).toBe('100');
      expect(request.request.params.get('offset')).toBe('0');
      request.flush(pageOf([makeItem('1')]));
    });

    it('asks for page after page until it has the total', () => {
      setup();
      expect(service.loading()).toBe(true);
      listRequest().flush(pageOf([makeItem('1', { name: 'First' })], 2));
      expect(service.loaded()).toBe(false);

      const second = listRequest();
      expect(second.request.params.get('offset')).toBe('1');
      second.flush(pageOf([makeItem('2', { name: 'Second' })], 2));

      expect(service.total()).toBe(2);
      expect(service.loaded()).toBe(true);
      expect(service.loading()).toBe(false);
    });

    it('stops at an empty page, even short of the total', () => {
      setup();
      listRequest().flush(pageOf([makeItem('1')], 5));

      listRequest().flush(pageOf([], 5));

      expect(service.loaded()).toBe(true);
      expect(service.total()).toBe(1);
    });

    it('lists the newest first', () => {
      load([
        makeItem('1', { name: 'Older', savedAt: OLDER }),
        makeItem('2', { name: 'Newer', savedAt: NEWER }),
      ]);

      expect(listedIds()).toEqual(['2', '1']);
    });

    it('says that it failed, reports it and loads again on demand', () => {
      setup();
      const report = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
      refuse(listRequest());
      expect(service.error()).toBe(true);
      expect(service.loaded()).toBe(false);
      expect(report).toHaveBeenCalledTimes(1);

      service.reload();

      expect(service.error()).toBe(false);
      expect(service.loading()).toBe(true);
      listRequest().flush(pageOf([makeItem('1')]));
      expect(service.loaded()).toBe(true);
    });

    it('asks nothing while nobody is signed in', () => {
      setup(null);

      service.reload();

      httpMock.expectNone(() => true);
      expect(service.loaded()).toBe(false);
    });
  });

  describe('when the signed-in user changes', () => {
    function signInAs(id: string | null): void {
      user.set(id ? { id } : null);
      TestBed.tick();
    }

    it('drops the list and loads the new one', () => {
      load([makeItem('1')]);

      signInAs(OTHER_USER);

      expect(service.total()).toBe(0);
      expect(service.loading()).toBe(true);
      listRequest().flush(pageOf([makeItem('9', { userId: OTHER_USER })]));
      expect(listedIds()).toEqual(['9']);
    });

    it('empties the list on sign-out', () => {
      load([makeItem('1')]);

      signInAs(null);

      expect(service.total()).toBe(0);
      httpMock.expectNone(() => true);
    });

    it('keeps the list when the same user is read anew, as after a token refresh', () => {
      load([makeItem('1')]);

      signInAs(USER);

      httpMock.expectNone(() => true);
      expect(service.total()).toBe(1);
    });

    it('sends nothing that was waiting, and takes no late answer into the new list', () => {
      load();
      follow(service.save(REQUEST));
      const saving = posted();
      remove();

      signInAs(OTHER_USER);
      listRequest().flush(pageOf([]));
      saving.flush(makeItem('2'));

      httpMock.expectNone(() => true);
      expect(service.total()).toBe(0);
    });

    it('restores nothing that another account removed', () => {
      load([makeItem('1')]);
      remove();
      deleted('1').flush(null);
      signInAs(OTHER_USER);
      listRequest().flush(pageOf([]));

      const restoring = follow(service.restore(makeItem('1')));

      expect(restoring.completed).toBe(true);
      expect(service.total()).toBe(0);
    });
  });

  describe('find()', () => {
    it('finds a place of a region under whichever category it was saved', () => {
      load([makeItem('1', { category: 'PLACE' })]);

      expect(service.find('Item', FRIULI)?.id).toBe('1');
      expect(service.find('Item', 'toscana')).toBeUndefined();
      expect(service.find('Other', FRIULI)).toBeUndefined();
    });
  });

  describe('save()', () => {
    it('lists the place before the server answers, then as the server stored it', () => {
      load([makeItem('1', { name: 'Older' })]);

      const saving = follow(service.save(REQUEST));

      expect(service.savedItems().map(({ name }) => name)).toEqual(['Item', 'Older']);
      posted().flush(makeItem('2', { savedAt: NEWER }));
      expect(listedIds()).toEqual(['2', '1']);
      expect(saving.completed).toBe(true);
    });

    it('sends the request without a subscriber', () => {
      load();

      service.save(REQUEST);

      posted().flush(makeItem('2'));
    });

    it('takes a refused place off the list', () => {
      load();

      const saving = follow(service.save(REQUEST));
      refuse(posted());

      expect(service.total()).toBe(0);
      expect(saving.failed).toBe(true);
    });
  });

  describe('unsave()', () => {
    it('takes the place off the list before the server answers', () => {
      load([makeItem('1')]);

      const removing = remove();

      expect(service.total()).toBe(0);
      deleted('1').flush(null);
      expect(removing.completed).toBe(true);
    });

    it('puts a refused removal back where it was', () => {
      load([makeItem('1', { savedAt: OLDER }), makeItem('2', { name: 'Newer', savedAt: NEWER })]);

      const removing = remove();
      refuse(deleted('1'));

      expect(listedIds()).toEqual(['2', '1']);
      expect(removing.failed).toBe(true);
    });

    it('counts a place the server no longer has as removed', () => {
      load([makeItem('1')]);

      const removing = remove();
      deleted('1').flush(null, NOT_FOUND);

      expect(service.total()).toBe(0);
      expect(removing.completed).toBe(true);
    });

    it('asks nothing about a place that is not listed', () => {
      load();

      const removing = remove();

      expect(removing.completed).toBe(true);
      httpMock.expectNone(() => true);
    });
  });

  describe('requests about one place', () => {
    it('removes a place whose save is still in flight once that has answered', () => {
      load();
      follow(service.save(REQUEST));
      const saving = posted();

      const removing = remove();

      expect(service.total()).toBe(0);
      httpMock.expectNone({ method: 'DELETE' });
      saving.flush(makeItem('2'));
      // The answer to the save was asked before the removal, so it does not list the place again.
      expect(service.total()).toBe(0);
      deleted('2').flush(null);
      expect(removing.completed).toBe(true);
      expect(service.total()).toBe(0);
    });

    it('has nothing to delete when the save it waited for is refused', () => {
      load();
      const saving = follow(service.save(REQUEST));
      const removing = remove();

      refuse(posted());

      expect(saving.failed).toBe(true);
      expect(removing.completed).toBe(true);
      expect(service.total()).toBe(0);
    });

    it('restores only once the removal has answered', () => {
      load([makeItem('1')]);
      remove();
      const removal = deleted('1');

      const restoring = follow(service.restore(makeItem('1')));

      expect(listedIds()).toEqual(['1']);
      httpMock.expectNone({ method: 'POST' });
      removal.flush(null);
      expect(listedIds()).toEqual(['1']);
      posted().flush(makeItem('2', { savedAt: NEWER }));
      expect(listedIds()).toEqual(['2']);
      expect(restoring.completed).toBe(true);
    });

    it('gives a restored place back its date and its place in the list', () => {
      const older = makeItem('1', { savedAt: OLDER });
      load([older, makeItem('3', { name: 'Newer', savedAt: NEWER })]);
      remove();
      deleted('1').flush(null);

      follow(service.restore(older));
      const restoring = posted();
      expect(restoring.request.body).toEqual({
        name: 'Item',
        category: 'RESTAURANT',
        region: FRIULI,
        description: 'Desc',
      });
      restoring.flush(makeItem('2', { savedAt: '2026-12-31T00:00:00Z' }));

      expect(listedIds()).toEqual(['3', '2']);
      expect(service.savedItems()[1].savedAt).toBe(OLDER);
    });

    it('keeps a restored place listed when its removal fails and the restore does too', () => {
      load([makeItem('1')]);
      const removing = remove();
      const restoring = follow(service.restore(makeItem('1')));

      refuse(deleted('1'));
      expect(listedIds()).toEqual(['1']);
      refuse(posted());

      expect(listedIds()).toEqual(['1']);
      expect(removing.failed).toBe(true);
      expect(restoring.failed).toBe(true);
    });

    it('takes a place off the list when it was removed and then refused back', () => {
      load([makeItem('1')]);
      remove();
      follow(service.restore(makeItem('1')));

      deleted('1').flush(null);
      refuse(posted());

      expect(service.total()).toBe(0);
    });

    it('sends them one by one, each about what the one before left on the server', () => {
      load([makeItem('1')]);
      remove();
      follow(service.restore(makeItem('1')));
      remove();

      deleted('1').flush(null);
      httpMock.expectNone({ method: 'DELETE' });
      posted().flush(makeItem('2'));
      deleted('2').flush(null);

      expect(service.total()).toBe(0);
    });

    it('does not hold up the requests about another place', () => {
      load([makeItem('1'), makeItem('3', { name: 'Other' })]);
      remove();

      follow(service.unsave('Other', FRIULI, 'RESTAURANT'));

      deleted('1').flush(null);
      deleted('3').flush(null);
    });
  });

  describe('isSendableAddress()', () => {
    const address = 'https://example.com/';

    it.each([
      [address, true],
      [`${address}${'a'.repeat(ADDRESS_LIMIT - address.length)}`, true],
      [`${address}${'a'.repeat(ADDRESS_LIMIT - address.length + 1)}`, false],
      ['/faro.webp', false],
      ['www.example.com', false],
      ['https:example.com', false],
      ['javascript:alert(1)', false],
    ])('answers %s with %s', (url, sendable) => {
      expect(isSendableAddress(url)).toBe(sendable);
    });
  });
});
