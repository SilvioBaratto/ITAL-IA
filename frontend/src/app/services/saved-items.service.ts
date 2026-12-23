import { ErrorHandler, Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subscription, tap, catchError, throwError, EMPTY } from 'rxjs';
import { environment } from '../../environments/environment';
import { RegionService } from './region.service';
import {
  SavedItem,
  SaveItemRequest,
  SavedItemCategory,
  PaginatedSavedItemsResponse,
} from '../models/saved-item.model';

const DEFAULT_LIMIT = 20;

// What is listed while the server has yet to store an item and give it its id.
function unansweredItem(item: SaveItemRequest): SavedItem {
  return {
    id: '',
    userId: '',
    savedAt: '',
    ...item,
    address: item.address ?? null,
    mapsUrl: item.mapsUrl ?? null,
    website: item.website ?? null,
    imageUrl: item.imageUrl ?? null,
  };
}

@Injectable({
  providedIn: 'root',
})
export class SavedItemsService {
  private readonly http = inject(HttpClient);
  private readonly regionService = inject(RegionService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly endpoint = `${environment.apiUrl}saved-items`;

  private readonly savedItemsMap = signal<Map<string, SavedItem>>(new Map());
  private readonly loadingSignal = signal(false);
  private readonly loadingMoreSignal = signal(false);
  private readonly errorSignal = signal(false);
  private readonly totalSignal = signal(0);
  private readonly offsetSignal = signal(0);
  private activeSubscription?: Subscription;
  // Taken out of the list as last loaded: they belong back in it whatever their region, since
  // "Carica altri" can bring places of other regions into it.
  private readonly takenOut = new Set<string>();

  readonly loading = this.loadingSignal.asReadonly();
  readonly loadingMore = this.loadingMoreSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();
  readonly total = this.totalSignal.asReadonly();
  readonly hasSavedItems = computed(() => this.savedItemsMap().size > 0);
  readonly savedItems = computed(() => Array.from(this.savedItemsMap().values()));
  readonly hasMore = computed(() => this.savedItemsMap().size < this.totalSignal());

  constructor() {
    effect(() => this.reload());
  }

  /**
   * Loads the first page of the selected region from scratch, abandoning a load still in flight.
   * `loading` and `error` follow the request; a failure is also reported to the `ErrorHandler`.
   */
  reload(): void {
    const region = this.regionService.selectedRegion();
    this.activeSubscription?.unsubscribe();
    this.loadingSignal.set(true);
    this.errorSignal.set(false);
    this.totalSignal.set(0);
    this.offsetSignal.set(0);
    this.takenOut.clear();

    this.activeSubscription = this.loadSavedItems(region.id).subscribe({
      error: (error: unknown) => {
        this.errorHandler.handleError(error);
        this.errorSignal.set(true);
        this.loadingSignal.set(false);
      },
    });
  }

  isSaved(name: string, region: string, category: string): boolean {
    return this.savedItemsMap().has(this.buildKey(name, region, category));
  }

  /**
   * Saves an item and lists it at once; a refusal takes the list back to how it was.
   *
   * @param item - what to save
   * @returns the item as the server stored it
   */
  save(item: SaveItemRequest): Observable<SavedItem> {
    return this.store(item, () => true);
  }

  /**
   * Saves a removed item again. It returns to the list only if that is still the list it was removed
   * from, or one of the item's own region.
   *
   * @param item - what was removed
   * @returns the item as the server stored it
   */
  restore(item: SaveItemRequest): Observable<SavedItem> {
    const key = this.buildKey(item.name, item.region, item.category);
    return this.store(item, () => this.belongsBack(key, item.region));
  }

  /**
   * Removes a listed item at once; a refusal puts it back, unless another region's list has been
   * loaded since. It completes without a request for an item that is not listed.
   */
  unsave(name: string, region: string, category: string): Observable<void> {
    const key = this.buildKey(name, region, category);
    const previousItem = this.savedItemsMap().get(key);
    if (!previousItem?.id) {
      return EMPTY;
    }

    this.removeFromMap(key);
    this.takenOut.add(key);
    this.totalSignal.update((t) => Math.max(0, t - 1));

    return this.http.delete<void>(`${this.endpoint}/${previousItem.id}`).pipe(
      catchError((err) => {
        if (this.belongsBack(key, region)) {
          this.addToMap(key, previousItem);
          this.totalSignal.update((t) => t + 1);
        }
        return throwError(() => err);
      }),
    );
  }

  /** Loads the first page, replacing the map entirely. Called on initial mount and region change. */
  loadSavedItems(
    region?: string,
    category?: SavedItemCategory,
  ): Observable<PaginatedSavedItemsResponse> {
    const params: Record<string, string> = {
      limit: String(DEFAULT_LIMIT),
      offset: '0',
    };
    if (region) params['region'] = region;
    if (category) params['category'] = category;

    return this.http.get<PaginatedSavedItemsResponse>(this.endpoint, { params }).pipe(
      tap((response) => {
        const map = new Map<string, SavedItem>();
        for (const item of response.data) {
          map.set(this.buildKey(item.name, item.region, item.category), item);
        }
        this.savedItemsMap.set(map);
        this.totalSignal.set(response.total);
        this.offsetSignal.set(response.data.length);
        this.loadingSignal.set(false);
      }),
    );
  }

  /** Loads the next page and merges items into the existing map. Triggered by "Load more". */
  loadMore(region?: string, category?: SavedItemCategory): Observable<PaginatedSavedItemsResponse> {
    const params: Record<string, string> = {
      limit: String(DEFAULT_LIMIT),
      offset: String(this.offsetSignal()),
    };
    if (region) params['region'] = region;
    if (category) params['category'] = category;

    this.loadingMoreSignal.set(true);

    return this.http.get<PaginatedSavedItemsResponse>(this.endpoint, { params }).pipe(
      tap((response) => {
        for (const item of response.data) {
          this.addToMap(this.buildKey(item.name, item.region, item.category), item);
        }
        this.totalSignal.set(response.total);
        this.offsetSignal.update((prev) => prev + response.data.length);
        this.loadingMoreSignal.set(false);
      }),
      catchError((err) => {
        this.loadingMoreSignal.set(false);
        return throwError(() => err);
      }),
    );
  }

  private store(item: SaveItemRequest, belongsInList: () => boolean): Observable<SavedItem> {
    const key = this.buildKey(item.name, item.region, item.category);
    const previousItem = this.savedItemsMap().get(key);
    if (belongsInList()) this.addToMap(key, unansweredItem(item));

    // Asked again with each answer: another region's list may have been loaded meanwhile.
    return this.http.post<SavedItem>(this.endpoint, item).pipe(
      tap((saved) => {
        if (!belongsInList()) return;
        this.addToMap(key, saved);
        this.totalSignal.update((t) => t + 1);
      }),
      catchError((err) => {
        if (belongsInList()) this.putBack(key, previousItem);
        return throwError(() => err);
      }),
    );
  }

  private belongsBack(key: string, region: string): boolean {
    return this.takenOut.has(key) || region === this.regionService.selectedRegion().id;
  }

  private putBack(key: string, previousItem: SavedItem | undefined): void {
    if (previousItem) this.addToMap(key, previousItem);
    else this.removeFromMap(key);
  }

  private buildKey(name: string, region: string, category: string): string {
    return `${name}:${region}:${category}`;
  }

  private addToMap(key: string, item: SavedItem): void {
    this.savedItemsMap.update((prev) => {
      const next = new Map(prev);
      next.set(key, item);
      return next;
    });
  }

  private removeFromMap(key: string): void {
    this.savedItemsMap.update((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }
}
