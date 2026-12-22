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

  readonly regionId = this.route.snapshot.paramMap.get('regionId') ?? '';
  // Named by the address; kept until the comuni have loaded and it can be looked up.
  private wantedName = this.route.snapshot.queryParamMap.get(COMUNE_PARAM);
  private readonly deepLinked = !!this.wantedName;
  private autoApplied = false;
  private readonly report = (error: unknown) => this.errorHandler.handleError(error);
  private readonly dismissed = signal(readDismissedSuggestions(this.report));
  private readonly locatedId = signal<string | null>(null);

  readonly comuni = computed(() => this.italiapediaService.comuniStore().get(this.regionId) ?? []);

  readonly comuniFailed = computed(() =>
    this.italiapediaService.comuniFailures().has(this.regionId),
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

  /** Filters on a comune picked by the user, or on the whole region for `null`. */
  select(comune: Comune | null): void {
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
    // Choosing the same comune again would empty its list, which nothing would then reload.
    if (id === (this.selected()?.id ?? null)) return;

    this.italiapediaService.setSelectedComune(id);
    this.italiapediaService.resetPaginatedCategories();
    this.italiapediaService.fetchStats(this.regionId, id);
  }

  private applyWantedName(): void {
    const comuni = this.comuni();
    const wanted = this.wantedName;
    if (!wanted || comuni.length === 0) return;
    this.wantedName = null;
    const match = comuni.find((comune) => sameName(comune, wanted));
    if (match) untracked(() => this.apply(match, false));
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
    if (this.isDismissed(nearby)) return;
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
