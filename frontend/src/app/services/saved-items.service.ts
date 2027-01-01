import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  effect,
  ErrorHandler,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import {
  AsyncSubject,
  catchError,
  concatMap,
  EMPTY,
  ignoreElements,
  map,
  Observable,
  of,
  Subscription,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

import { environment } from '../../environments/environment';
import {
  PaginatedSavedItemsResponse,
  SavedItem,
  SavedItemCategory,
  SaveItemRequest,
} from '../models/saved-item.model';
import { AuthService } from './auth.service';

// The most places the API hands out at once.
const PAGE_SIZE = 100;
// The API refuses an address beyond this length, or without its scheme and both slashes.
const ADDRESS_MAX_LENGTH = 1000;
const ABSOLUTE_WEB_ADDRESS = /^https?:\/\//i;
const HTTP_NOT_FOUND = 404;

/** What tells one saved place from another, as the server does. */
export type SavedPlaceIdentity = Pick<SaveItemRequest, 'name' | 'region' | 'category'>;

/** A place with requests that the server has not all answered. */
interface PendingPlace {
  /** The place as the server has it after the answers so far; undefined when it does not have it. */
  stored: SavedItem | undefined;
  /** How many requests have been asked about it: only the answer to the last one sets the list. */
  asked: number;
  /** Emits once the last of them has been answered, however it went. */
  answered: Observable<unknown>;
}

/**
 * Tells whether the API takes an address as one of a place's links.
 *
 * @param url - the address to check
 * @returns whether it is a complete http(s) URL of at most 1000 characters
 */
export function isSendableAddress(url: string): boolean {
  return url.length <= ADDRESS_MAX_LENGTH && ABSOLUTE_WEB_ADDRESS.test(url) && URL.canParse(url);
}

/**
 * Identifies a saved place across fetching, saving and restoring it, which may change its id.
 *
 * @param place - the place to identify
 */
export function placeKey({ name, region, category }: SavedPlaceIdentity): string {
  return `${name}:${region}:${category}`;
}

// What is listed while the server has yet to store a place and give it its id.
function unansweredItem(request: SaveItemRequest, userId: string): SavedItem {
  return {
    id: '',
    userId,
    savedAt: new Date().toISOString(),
    ...request,
    address: request.address ?? null,
    mapsUrl: request.mapsUrl ?? null,
    website: request.website ?? null,
    imageUrl: request.imageUrl ?? null,
  };
}

function requestToSave(item: SavedItem): SaveItemRequest {
  return {
    name: item.name,
    category: item.category,
    region: item.region,
    description: item.description,
    address: item.address ?? undefined,
    mapsUrl: item.mapsUrl ?? undefined,
    website: item.website ?? undefined,
    imageUrl: item.imageUrl ?? undefined,
  };
}

const newestFirst = (first: SavedItem, second: SavedItem) =>
  new Date(second.savedAt).getTime() - new Date(first.savedAt).getTime();

/**
 * Every saved place of the signed-in user. The list changes as soon as a change is asked, while the
 * requests about one place are sent one after another, in the order they were asked.
 */
@Injectable({ providedIn: 'root' })
export class SavedItemsService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly endpoint = `${environment.apiUrl}saved-items`;

  private readonly userId = computed(() => this.authService.currentUser()?.id);
  private readonly places = signal<ReadonlyMap<string, SavedItem>>(new Map());
  private readonly status = signal<'loading' | 'loaded' | 'failed'>('loading');
  // Replaced when the account changes, which drops what was still to be sent for the previous one.
  private pending = new Map<string, PendingPlace>();
  private listLoad?: Subscription;

  readonly loading = computed(() => this.status() === 'loading');
  /** Whether the list is known: until then no place can be told to be saved or not. */
  readonly loaded = computed(() => this.status() === 'loaded');
  readonly error = computed(() => this.status() === 'failed');
  /** Newest first. */
  readonly savedItems = computed(() => [...this.places().values()].sort(newestFirst));
  readonly total = computed(() => this.places().size);
  readonly hasSavedItems = computed(() => this.total() > 0);

  constructor() {
    effect(() => {
      this.userId();
      untracked(() => {
        this.pending = new Map();
        this.reload();
      });
    });
  }

  /**
   * Loads the whole list from scratch, abandoning a load still in flight. `loading`, `loaded` and
   * `error` follow it; a failure is also reported to the `ErrorHandler`. With nobody signed in the
   * list stays empty and nothing is asked.
   */
  reload(): void {
    this.listLoad?.unsubscribe();
    this.places.set(new Map());
    this.status.set('loading');
    if (!this.userId()) return;

    this.listLoad = this.fetchAfter([]).subscribe({
      next: (items) => {
        this.places.set(new Map(items.map((item) => [placeKey(item), item])));
        this.status.set('loaded');
      },
      error: (error: unknown) => {
        this.errorHandler.handleError(error);
        this.status.set('failed');
      },
    });
  }

  /**
   * @param name - the place's name, exactly
   * @param region - the id of its region
   * @returns the listed place, under whichever category it was saved, or undefined
   */
  find(name: string, region: string): SavedItem | undefined {
    return this.savedItems().find((item) => item.name === name && item.region === region);
  }

  /**
   * Saves a place, listing it at once. A refusal takes the list back to what the server has.
   *
   * @param request - what to save
   * @returns completes once the server has stored it; the request is sent without a subscriber too
   */
  save(request: SaveItemRequest): Observable<void> {
    const unanswered = unansweredItem(request, this.userId() ?? '');
    return this.ask(placeKey(request), unanswered, () => this.post(request));
  }

  /**
   * Saves a removed place again, as it was and where it was in the list. It does nothing for a place
   * removed by another account than the signed-in one.
   *
   * @param item - the place as it was before its removal
   * @returns completes once the server has stored it
   */
  restore(item: SavedItem): Observable<void> {
    if (item.userId !== this.userId()) return EMPTY;
    return this.ask(placeKey(item), item, () => this.post(requestToSave(item), item.savedAt));
  }

  /**
   * Removes a listed place at once; a refusal puts it back. A place the server no longer has counts
   * as removed.
   *
   * @returns completes once the server has removed it, or at once for a place that is not listed
   */
  unsave(name: string, region: string, category: SavedItemCategory): Observable<void> {
    const key = placeKey({ name, region, category });
    if (!this.places().has(key)) return EMPTY;
    return this.ask(key, undefined, (stored) => this.delete(stored));
  }

  private pendingPlace(key: string): PendingPlace {
    const place = this.pending.get(key) ?? {
      stored: this.places().get(key),
      asked: 0,
      answered: of(null),
    };
    this.pending.set(key, place);
    return place;
  }

  // Only the answer to a place's last request sets the list, and none does after an account change.
  private settle(
    requests: Map<string, PendingPlace>,
    key: string,
    place: PendingPlace,
    turn: number,
  ): void {
    if (turn !== place.asked || requests !== this.pending) return;
    requests.delete(key);
    this.list(key, place.stored);
  }

  private ask(
    key: string,
    optimistic: SavedItem | undefined,
    send: (stored: SavedItem | undefined) => Observable<SavedItem | undefined>,
  ): Observable<void> {
    const requests = this.pending;
    const place = this.pendingPlace(key);
    const turn = ++place.asked;
    const previous = place.answered;
    // Both replay their end to whoever subscribes after it.
    const answered = new AsyncSubject<null>();
    const outcome = new AsyncSubject<void>();
    place.answered = answered;
    this.list(key, optimistic);

    const onAnswered = () => {
      this.settle(requests, key, place, turn);
      answered.next(null);
      answered.complete();
    };
    previous
      .pipe(
        concatMap(() => (requests === this.pending ? send(place.stored) : EMPTY)),
        tap({ next: (stored) => (place.stored = stored), error: onAnswered, complete: onAnswered }),
        ignoreElements(),
      )
      .subscribe(outcome);
    return outcome;
  }

  private post(request: SaveItemRequest, keptSavedAt?: SavedItem['savedAt']) {
    return this.http
      .post<SavedItem>(this.endpoint, request)
      .pipe(map((saved) => (keptSavedAt ? { ...saved, savedAt: keptSavedAt } : saved)));
  }

  private delete(stored: SavedItem | undefined): Observable<undefined> {
    // The save it was to reverse failed, so there is nothing on the server.
    if (!stored) return of(undefined);
    return this.http.delete<unknown>(`${this.endpoint}/${stored.id}`).pipe(
      // Already gone, removed on another device for instance, which is what was asked.
      catchError((error: HttpErrorResponse) =>
        error.status === HTTP_NOT_FOUND ? of(null) : throwError(() => error),
      ),
      map(() => undefined),
    );
  }

  private fetchAfter(fetched: SavedItem[]): Observable<SavedItem[]> {
    const params = { limit: PAGE_SIZE, offset: fetched.length };
    return this.http.get<PaginatedSavedItemsResponse>(this.endpoint, { params }).pipe(
      switchMap(({ data, total }) => {
        const all = [...fetched, ...data];
        // An empty page ends it too: a removal elsewhere meanwhile puts `total` out of reach.
        return data.length && all.length < total ? this.fetchAfter(all) : of(all);
      }),
    );
  }

  private list(key: string, item: SavedItem | undefined): void {
    this.places.update((places) => {
      const next = new Map(places);
      if (item) next.set(key, item);
      else next.delete(key);
      return next;
    });
  }
}
