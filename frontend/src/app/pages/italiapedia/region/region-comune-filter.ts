import {
  computed,
  effect,
  ErrorHandler,
  inject,
  Injectable,
  OnDestroy,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { Comune } from '../../../models/comune.model';
import { GeolocationService, GeoPermissionState } from '../../../services/geolocation.service';
import { ItaliapediaService } from '../../../services/italiapedia.service';
import { distanceKm } from '../../../shared/utils/distance';
import { readDismissedSuggestions, storeDismissedSuggestions } from './dismissed-suggestions';

// A desktop located by its Wi-Fi can be this far off, so a match further away is not trusted.
const MAX_DISTANCE_KM = 15;
const LOCATION_GRANTED: GeoPermissionState = 'granted';

/** The query parameter that names the comune a region page is filtered on. */
export const COMUNE_PARAM = 'comune';

const sameName = (comune: Comune, name: string) => comune.name.toLowerCase() === name.toLowerCase();

/** What became of each region's comune filter, remembered for as long as the app stays open. */
@Injectable({ providedIn: 'root' })
export class ComuneFilterHistory {
  /** The regions whose filter the user cleared. */
  readonly clearedRegionIds = new Set<string>();
  /** By region, the comune last filtered on because the user was there; `null` for any other. */
  readonly locatedIds = new Map<string, string | null>();
}

/**
 * The comune filter of one region page, chosen by hand, by the address or by where the user is.
 * A page provides its own: it reads the region from the route once, and clears the filter when the
 * page goes.
 */
@Injectable()
export class RegionComuneFilter implements OnDestroy {
  private readonly italiapediaService = inject(ItaliapediaService);
  private readonly geoService = inject(GeolocationService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly route = inject(ActivatedRoute);
  private readonly history = inject(ComuneFilterHistory);

  readonly regionId = this.route.snapshot.paramMap.get('regionId') ?? '';
  // Named by the address; kept until the comuni have loaded and it can be looked up.
  private readonly pendingName = signal(this.route.snapshot.queryParamMap.get(COMUNE_PARAM));
  /** The comune the address names, until there is a list to look it up in. */
  readonly wantedName = this.pendingName.asReadonly();
  private readonly deepLinked = !!this.pendingName();
  private autoApplied = false;
  private readonly report = (error: unknown) => this.errorHandler.handleError(error);
  private readonly dismissed = signal(readDismissedSuggestions(this.report));
  // From the history, so that Back finds the filter still marked as taken from the location.
  private readonly locatedId = signal(this.history.locatedIds.get(this.regionId) ?? null);

  readonly comuni = computed(() => this.italiapediaService.comuniStore().get(this.regionId) ?? []);

  readonly comuniFailed = computed(() =>
    this.italiapediaService.comuniFailures().has(this.regionId),
  );

  readonly comuniLoading = computed(
    () => !this.italiapediaService.comuniStore().has(this.regionId) && !this.comuniFailed(),
  );

  readonly selected = this.italiapediaService.selectedComune;

  private readonly nearby = computed<Comune | null>(() => {
    const name = this.geoService.comuneName();
    const match = name ? this.comuni().find((comune) => sameName(comune, name)) : undefined;
    if (!match) return null;
    const position = this.geoService.position();
    return position && distanceKm(position, match) > MAX_DISTANCE_KM ? null : match;
  });

  /** The user's comune, to offer as a filter; `null` once it is the filter or was turned down. */
  readonly suggested = computed(() => {
    const nearby = this.nearby();
    if (!nearby || this.selected()?.id === nearby.id) return null;
    return this.isDismissed(nearby) ? null : nearby;
  });

  /** The comune filtered on, when it was taken from where the user is. */
  readonly located = computed(() => {
    const selected = this.selected();
    return selected && selected.id === this.locatedId() ? selected : null;
  });

  /** The user's comune when it belongs to another region that has been visited. */
  readonly elsewhere = computed<Comune | null>(() => {
    const name = this.geoService.comuneName();
    if (!name || this.nearby()) return null;
    const others = [...this.italiapediaService.comuniStore().values()].flat();
    return (
      others.find((comune) => comune.regionId !== this.regionId && sameName(comune, name)) ?? null
    );
  });

  constructor() {
    effect(() => this.applyWantedName());
    effect(() => this.locateSilently());
    effect(() => this.applyWhereTheUserIs());
  }

  ngOnDestroy(): void {
    this.italiapediaService.setSelectedComune(null);
  }

  /** Loads the comuni of the region, or tries again after a failure. */
  load(): void {
    this.italiapediaService.fetchComuni(this.regionId);
  }

  /**
   * Filters on a comune picked by the user, or on the whole region for `null`. Either choice stops
   * the address and the location from filtering this page; a cleared filter also keeps the
   * location from filtering the region again while the app stays open.
   */
  select(comune: Comune | null): void {
    this.pendingName.set(null);
    this.autoApplied = true;
    if (!comune && this.selected()) this.history.clearedRegionIds.add(this.regionId);
    this.apply(comune, false);
  }

  /** Filters on the suggested comune. */
  applySuggestion(): void {
    const nearby = this.nearby();
    if (nearby) this.apply(nearby, true);
  }

  /** Stops suggesting, and applying, the user's comune on this and later visits. */
  dismissSuggestion(): void {
    const nearby = this.nearby();
    if (!nearby) return;
    this.dismissed.update((keys) => new Set(keys).add(this.dismissalKey(nearby)));
    storeDismissedSuggestions(this.dismissed(), this.report);
  }

  /** Drops the filter taken from where the user is, and does not suggest it again. */
  removeLocationFilter(): void {
    this.dismissSuggestion();
    this.apply(null, false);
  }

  private apply(comune: Comune | null, fromLocation: boolean): void {
    const id = comune?.id ?? null;
    this.locatedId.set(fromLocation ? id : null);
    this.history.locatedIds.set(this.regionId, this.locatedId());
    // Choosing the same comune again would empty its list, which nothing would then reload.
    if (id === (this.selected()?.id ?? null)) return;

    // A new choice starts its lists from their first page.
    this.italiapediaService.resetPaginatedCategories();
    this.filterOn(id);
  }

  private filterOn(comuneId: string | null): void {
    this.italiapediaService.setSelectedComune(comuneId);
    this.italiapediaService.fetchStats(this.regionId, comuneId);
  }

  private applyWantedName(): void {
    const comuni = this.comuni();
    const wanted = this.pendingName();
    if (!wanted || comuni.length === 0) return;
    const match = comuni.find((comune) => sameName(comune, wanted));
    untracked(() => {
      // Not `apply`: coming back to an address must find the pages of its lists still loaded.
      if (match) this.filterOn(match.id);
      this.pendingName.set(null);
    });
  }

  // Browsers do not prompt once permission is granted, so this never interrupts the user.
  private locateSilently(): void {
    if (this.geoService.permissionState() !== LOCATION_GRANTED) return;
    untracked(() => void this.geoService.locateIfGranted());
  }

  private applyWhereTheUserIs(): void {
    const nearby = this.nearby();
    // Once per page, and never over a comune the user or the address already chose.
    if (this.autoApplied || this.deepLinked || this.selected() || !nearby) return;
    if (this.isDismissed(nearby) || this.history.clearedRegionIds.has(this.regionId)) return;
    this.autoApplied = true;
    untracked(() => this.apply(nearby, true));
  }

  private isDismissed(comune: Comune): boolean {
    return this.dismissed().has(this.dismissalKey(comune));
  }

  private dismissalKey(comune: Comune): string {
    return `${comune.id}:${this.regionId}`;
  }
}
