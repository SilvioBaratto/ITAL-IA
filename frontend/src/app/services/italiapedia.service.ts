import { ErrorHandler, Injectable, inject, signal, computed, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { environment } from '../../environments/environment';
import { PoiCategory, PointOfInterest, PaginatedPoiResponse, PoiStatItem } from '../models/poi.model';
import { Comune, PaginatedComuneResponse } from '../models/comune.model';

/// Page size used by the single-category "flat list + auto-load" mode.
const SINGLE_CATEGORY_PAGE_SIZE = 50;

// The comune field offers the whole list, so it is asked for in one request.
const COMUNI_PAGE_SIZE = 1000;

/** How many places of each category are shown while all categories are. */
export const TUTTI_PREVIEW_SIZE = 6;

export type CategoryViewMode = 'preview' | 'paginated';

export interface CategoryPageState {
  items: PointOfInterest[];
  total: number;
  loading: boolean;
  /** Whether the latest request failed; `items` and `total` then hold what earlier ones loaded. */
  failed: boolean;
  mode: CategoryViewMode;
}

/// Key shape: `${regionId}:${comuneId ?? ''}:${category}:${mode}`
/// The empty-string fallback for comuneId keeps the key compact; there's
/// no valid comuneId equal to '' so collisions are impossible.
export function buildCategoryKey(
  regionId: string,
  comuneId: string | null,
  category: PoiCategory,
  mode: CategoryViewMode,
): string {
  return `${regionId}:${comuneId ?? ''}:${category}:${mode}`;
}

// How many places each mode asks for at a time, and in which order of the API.
const PAGE_OF_MODE = {
  preview: { limit: TUTTI_PREVIEW_SIZE, order: 'curated' },
  paginated: { limit: SINGLE_CATEGORY_PAGE_SIZE, order: 'default' },
} as const;

/** Which places of a category are asked for. */
interface PlacesQuery {
  regionId: string;
  comuneId: string | null;
  category: PoiCategory;
  mode: CategoryViewMode;
  offset: number;
}

type LoadedPlaces = Pick<CategoryPageState, 'items' | 'total'>;

function placesParams({ regionId, comuneId, category, mode, offset }: PlacesQuery) {
  const { limit, order } = PAGE_OF_MODE[mode];
  const params: Record<string, string> = {
    regionId,
    category,
    limit: String(limit),
    offset: String(offset),
    order,
  };
  if (comuneId) params['comuneId'] = comuneId;
  return params;
}

// The first page may be asked for again; a later one only while places are missing from it on.
function isPageWanted(state: CategoryPageState | undefined, offset: number): boolean {
  if (!state) return true;
  if (state.loading) return false;
  if (offset === 0) return true;
  return state.items.length < state.total && offset >= state.items.length;
}

const asNumber = (value: number | string) =>
  typeof value === 'string' ? parseFloat(value) : value;

// The API sends Prisma's decimal fields as strings, and the app measures distances with them.
function withNumericCoordinates(comune: Comune): Comune {
  return {
    ...comune,
    latitude: asNumber(comune.latitude),
    longitude: asNumber(comune.longitude),
  };
}

@Injectable({
  providedIn: 'root',
})
export class ItaliapediaService {
  private readonly http = inject(HttpClient);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly endpoint = `${environment.apiUrl}poi`;
  private readonly comuniEndpoint = `${environment.apiUrl}comuni`;

  // ---------- Legacy flat API (landing page + poi detail page) ----------
  // Kept intact so italiapedia-landing.ts and italiapedia-poi.ts don't
  // need to change. The region page uses the paginated API below.
  private readonly cache = new Map<string, PointOfInterest[]>();
  private readonly poisSignal = signal<PointOfInterest[]>([]);
  private readonly selectedPoiSignal = signal<PointOfInterest | null>(null);
  private readonly loadingSignal = signal(false);
  private readonly errorSignal = signal(false);
  private readonly statsSignal = signal<PoiStatItem[]>([]);
  private readonly statsLoadingSignal = signal(false);
  private readonly statsErrorSignal = signal(false);
  private statsRequest?: Subscription;
  private statsRegionId = '';
  private readonly relatedPoisSignal = signal<PointOfInterest[]>([]);

  readonly pois = this.poisSignal.asReadonly();
  readonly selectedPoi = this.selectedPoiSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();
  readonly stats = this.statsSignal.asReadonly();
  /// Tracks the in-flight state of `fetchStats` independently of the POI
  /// `loading` flag, so the landing hero (which now derives its counts from
  /// the stats aggregate) can show its skeleton without coupling to the
  /// legacy flat POI fetch.
  readonly statsLoading = this.statsLoadingSignal.asReadonly();
  /** Whether the latest `fetchStats` failed; `stats` then still holds what an earlier one loaded. */
  readonly statsError = this.statsErrorSignal.asReadonly();
  readonly relatedPois = this.relatedPoisSignal.asReadonly();

  fetchPois(regionId: string, category?: PoiCategory): void {
    const cacheKey = category ? `${regionId}:${category}` : regionId;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.poisSignal.set(cached);
      return;
    }

    this.loadingSignal.set(true);
    this.errorSignal.set(false);

    const params: Record<string, string> = {
      regionId,
      limit: '100',
    };
    if (category) {
      params['category'] = category;
    }

    this.http.get<PaginatedPoiResponse>(this.endpoint, { params }).subscribe({
      next: (response) => {
        this.cache.set(cacheKey, response.data);
        this.poisSignal.set(response.data);
        this.loadingSignal.set(false);
      },
      error: () => {
        this.errorSignal.set(true);
        this.loadingSignal.set(false);
      },
    });
  }

  /**
   * Loads the number of places per category of a region, or of one of its comuni. `stats`,
   * `statsLoading` and `statsError` follow the latest call, which gives up one still unanswered.
   * A call for another region empties `stats` at once. A failure is also reported to the
   * `ErrorHandler`.
   */
  fetchStats(regionId: string, comuneId?: string | null): void {
    const params: Record<string, string> = { regionId };
    if (comuneId) params['comuneId'] = comuneId;

    this.statsRequest?.unsubscribe();
    if (regionId !== this.statsRegionId) this.statsSignal.set([]);
    this.statsRegionId = regionId;
    this.statsLoadingSignal.set(true);
    this.statsErrorSignal.set(false);

    this.statsRequest = this.http
      .get<PoiStatItem[]>(`${this.endpoint}/stats`, { params })
      .subscribe({
        next: (stats) => {
          this.statsSignal.set(stats);
          this.statsLoadingSignal.set(false);
        },
        error: (error: unknown) => {
          this.statsErrorSignal.set(true);
          this.statsLoadingSignal.set(false);
          this.errorHandler.handleError(error);
        },
      });
  }

  fetchPoi(poiId: string): void {
    this.loadingSignal.set(true);
    this.errorSignal.set(false);

    this.http.get<PointOfInterest>(`${this.endpoint}/${poiId}`).subscribe({
      next: (poi) => {
        this.selectedPoiSignal.set(poi);
        this.loadingSignal.set(false);
      },
      error: () => {
        this.errorSignal.set(true);
        this.loadingSignal.set(false);
      },
    });
  }

  fetchRelated(poiId: string): void {
    this.http.get<PointOfInterest[]>(`${this.endpoint}/${poiId}/related`).subscribe({
      next: (related) => this.relatedPoisSignal.set(related),
      error: () => { /* related POIs are non-critical, fail silently */ },
    });
  }

  clearSelectedPoi(): void {
    this.selectedPoiSignal.set(null);
  }

  clearRelatedPois(): void {
    this.relatedPoisSignal.set([]);
  }

  // ---------- Comuni (region-scoped list) ----------
  private readonly comuniCache = new Map<string, Comune[]>();
  private readonly comuniByRegionSignal = signal<Map<string, Comune[]>>(new Map());
  private readonly pendingComuni = new Set<string>();
  private readonly comuniFailuresSignal = signal<ReadonlySet<string>>(new Set());
  /** The regions whose latest request for comuni failed. */
  readonly comuniFailures = this.comuniFailuresSignal.asReadonly();

  /// All comuni currently loaded for the given region. Returns an empty
  /// array until `fetchComuni(regionId)` has resolved.
  comuniForRegion(regionId: string): Comune[] {
    return this.comuniByRegionSignal().get(regionId) ?? [];
  }

  /// Reactive accessor: use this inside `computed()` so the UI updates
  /// when the comune list for a region is loaded asynchronously.
  readonly comuniStore = this.comuniByRegionSignal.asReadonly();

  /**
   * Loads the comuni of a region into `comuniStore`, once: it does nothing while they are on their
   * way or once they are there. A failure is listed in `comuniFailures` until the next call, and
   * reported to the `ErrorHandler`.
   */
  fetchComuni(regionId: string): void {
    if (this.comuniCache.has(regionId) || this.pendingComuni.has(regionId)) return;

    this.pendingComuni.add(regionId);
    this.setComuniFailed(regionId, false);

    this.http
      .get<PaginatedComuneResponse>(this.comuniEndpoint, {
        params: { regionId, limit: String(COMUNI_PAGE_SIZE) },
      })
      .subscribe({
        next: ({ data }) => this.storeComuni(regionId, data.map(withNumericCoordinates)),
        error: (error: unknown) => this.failComuni(regionId, error),
      });
  }

  private storeComuni(regionId: string, comuni: Comune[]): void {
    this.pendingComuni.delete(regionId);
    this.comuniCache.set(regionId, comuni);
    this.comuniByRegionSignal.update((byRegion) => new Map(byRegion).set(regionId, comuni));
  }

  private failComuni(regionId: string, error: unknown): void {
    this.pendingComuni.delete(regionId);
    this.setComuniFailed(regionId, true);
    this.errorHandler.handleError(error);
  }

  private setComuniFailed(regionId: string, failed: boolean): void {
    this.comuniFailuresSignal.update((failures) => {
      const next = new Set(failures);
      if (failed) next.add(regionId);
      else next.delete(regionId);
      return next;
    });
  }

  // ---------- Selected comune (global filter state) ----------
  // Lives in the service so that effects outside the region component
  // (notably the geolocation sync) can write to it without prop drilling.
  private readonly selectedComuneIdSignal = signal<string | null>(null);
  readonly selectedComuneId = this.selectedComuneIdSignal.asReadonly();

  setSelectedComune(comuneId: string | null): void {
    this.selectedComuneIdSignal.set(comuneId);
  }

  /// Derived comune object for the currently-selected id. Returns null
  /// when nothing is selected or when the comune list for the region
  /// hasn't loaded yet.
  readonly selectedComune = computed<Comune | null>(() => {
    const id = this.selectedComuneIdSignal();
    if (!id) return null;
    for (const list of this.comuniByRegionSignal().values()) {
      const found = list.find((c) => c.id === id);
      if (found) return found;
    }
    return null;
  });

  // ---------- Paginated category store (region page) ----------
  private readonly categoryStoreSignal = signal<Map<string, CategoryPageState>>(new Map());

  /// Reactive accessor for the full store. Components build a key via
  /// `buildCategoryKey` and read `categoryStore().get(key)` inside a
  /// `computed()`.
  readonly categoryStore = this.categoryStoreSignal.asReadonly();

  /**
   * Loads the first places of a category, the best documented first, under its `preview` key. It
   * does nothing while they are on their way or once they are there; after a failure, which is
   * reported to the `ErrorHandler`, it asks again. Safe to call from inside an `effect`.
   */
  loadCategoryPreview(regionId: string, comuneId: string | null, category: PoiCategory): void {
    const query: PlacesQuery = { regionId, comuneId, category, mode: 'preview', offset: 0 };
    const current = this.stateOf(query);
    if (current && !current.failed) return;
    this.loadPlaces(query);
  }

  /**
   * Loads one page of a category, in the API's default order, under its `paginated` key: offset 0
   * starts the list again, any other adds to it. It does nothing while a page is on its way, nor
   * for a later offset whose places are already there or do not exist. A failure keeps what was
   * loaded, and is reported to the `ErrorHandler`. Safe to call from inside an `effect`.
   *
   * @param offset - how many places come before the page
   */
  loadCategoryPage(
    regionId: string,
    comuneId: string | null,
    category: PoiCategory,
    offset: number,
  ): void {
    const query: PlacesQuery = { regionId, comuneId, category, mode: 'paginated', offset };
    // A sticky intersection observer fires rapidly, and would ask for the same page twice.
    if (!isPageWanted(this.stateOf(query), offset)) return;
    this.loadPlaces(query);
  }

  private loadPlaces(query: PlacesQuery): void {
    this.writeLoading(query);
    this.http.get<PaginatedPoiResponse>(this.endpoint, { params: placesParams(query) }).subscribe({
      next: (response) => this.writeLoaded(query, response),
      error: (error: unknown) => this.writeFailed(query, error),
    });
  }

  private writeLoading(query: PlacesQuery): void {
    const { items, total } = this.placesOf(query);
    const kept = { items: query.offset === 0 ? [] : items, total };
    this.writeState(query, { ...kept, loading: true, failed: false });
  }

  private writeLoaded(query: PlacesQuery, { data, total }: PaginatedPoiResponse): void {
    const earlier = query.offset === 0 ? [] : this.placesOf(query).items;
    this.writeState(query, { items: [...earlier, ...data], total, loading: false, failed: false });
  }

  private writeFailed(query: PlacesQuery, error: unknown): void {
    this.writeState(query, { ...this.placesOf(query), loading: false, failed: true });
    this.errorHandler.handleError(error);
  }

  private writeState(query: PlacesQuery, state: Omit<CategoryPageState, 'mode'>): void {
    const { regionId, comuneId, category, mode } = query;
    const key = buildCategoryKey(regionId, comuneId, category, mode);
    this.categoryStoreSignal.update((store) => new Map(store).set(key, { ...state, mode }));
  }

  // Untracked: an effect that loads places would otherwise re-run on the store's every write.
  private stateOf({ regionId, comuneId, category, mode }: PlacesQuery) {
    const key = buildCategoryKey(regionId, comuneId, category, mode);
    return untracked(() => this.categoryStoreSignal().get(key));
  }

  private placesOf(query: PlacesQuery): LoadedPlaces {
    const state = this.stateOf(query);
    return { items: state?.items ?? [], total: state?.total ?? 0 };
  }

  /// Drops every `paginated` entry in the store. Called when the active
  /// comune filter changes so stale single-category lists don't stick
  /// around across filter changes.
  resetPaginatedCategories(): void {
    this.categoryStoreSignal.update((m) => {
      const next = new Map<string, CategoryPageState>();
      for (const [k, v] of m) {
        if (v.mode !== 'paginated') next.set(k, v);
      }
      return next;
    });
  }
}
