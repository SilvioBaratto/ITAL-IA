import { CdkScrollable } from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, Router } from '@angular/router';

import { Comune } from '../../../models/comune.model';
import { PoiCategory } from '../../../models/poi.model';
import {
  buildCategoryKey,
  CategoryViewMode,
  ItaliapediaService,
} from '../../../services/italiapedia.service';
import { RegionService } from '../../../services/region.service';
import { BreadcrumbComponent, BreadcrumbItem } from '../../../shared/breadcrumb/breadcrumb';
import { ComuneComboboxComponent } from '../../../shared/comune-combobox/comune-combobox';
import { RegionCardComponent } from '../../../shared/region-card/region-card';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton';
import { isPoiCategory } from '../../../shared/utils/category-badge';
import { HorizontalScrollDirective } from '../../../shared/utils/horizontal-scroll.directive';
import { RememberScrollDirective } from '../remember-scroll';
import { CategoryChipsComponent } from './category-chips';
import { CARD_SKELETON_HEIGHT, CategorySectionComponent } from './category-section';
import {
  ALL_FILTER,
  categoryChips,
  CategoryFilter,
  CategorySection,
  categorySections,
  totalPlaces,
} from './category-sections';
import { LoadErrorComponent } from './load-error';
import { LocationNoticeComponent } from './location-notice';
import { COMUNE_PARAM, RegionComuneFilter } from './region-comune-filter';
import { RegionHeaderComponent } from './region-header';

const SKELETON_CARD_COUNT = 6;
const LANDING_PATH = '/italiapedia';
const CATEGORY_PARAM = 'category';

const filterNamed = (name: string | null): CategoryFilter =>
  name && isPoiCategory(name) ? name : ALL_FILTER;

/** The guide to one region: its numbers, its places by category and comune, and its neighbours. */
@Component({
  selector: 'app-italiapedia-region',
  templateUrl: './italiapedia-region.html',
  styleUrl: './italiapedia-region.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'scroll-pane', tabindex: '-1' },
  // `CdkScrollable` so that overlays opened from the page, such as the comune list, follow its scroll.
  hostDirectives: [CdkScrollable, RememberScrollDirective],
  providers: [RegionComuneFilter],
  imports: [
    BreadcrumbComponent,
    CategoryChipsComponent,
    CategorySectionComponent,
    ComuneComboboxComponent,
    HorizontalScrollDirective,
    LoadErrorComponent,
    LocationNoticeComponent,
    MatButton,
    RegionCardComponent,
    RegionHeaderComponent,
    SkeletonComponent,
  ],
})
export class ItaliapediaRegionComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly italiapediaService = inject(ItaliapediaService);
  private readonly regionService = inject(RegionService);
  private readonly scrollable = inject(CdkScrollable);
  protected readonly comuneFilter = inject(RegionComuneFilter);

  private readonly regionId = this.comuneFilter.regionId;
  protected readonly skeletonCards = Array.from({ length: SKELETON_CARD_COUNT }, (_, card) => card);
  protected readonly cardSkeletonHeight = CARD_SKELETON_HEIGHT;
  protected readonly allFilter = ALL_FILTER;
  private readonly categoryChips = viewChild.required(CategoryChipsComponent);

  protected readonly activeFilter = signal(
    filterNamed(this.route.snapshot.queryParamMap.get(CATEGORY_PARAM)),
  );

  protected readonly region = computed(
    () => this.regionService.regions().find((region) => region.id === this.regionId) ?? null,
  );

  protected readonly breadcrumbs = computed<BreadcrumbItem[]>(() => [
    { label: 'Italiapedia', route: LANDING_PATH },
    { label: this.region()?.name ?? 'Regione' },
  ]);

  protected readonly relatedRegions = computed(() => {
    const current = this.region();
    if (!current) return [];
    return this.regionService
      .regions()
      .filter((region) => region.group === current.group && region.id !== current.id);
  });

  protected readonly statsLoading = this.italiapediaService.statsLoading;
  protected readonly statsFailed = this.italiapediaService.statsError;

  // After a failure the service still holds earlier numbers, which may be another comune's.
  private readonly stats = computed(() =>
    this.statsFailed() ? [] : this.italiapediaService.stats(),
  );

  protected readonly placeCount = computed(() => totalPlaces(this.stats()));
  protected readonly categoryCount = computed(() => this.stats().length);

  private readonly numbersMissing = computed(
    () => this.statsFailed() || (this.statsLoading() && this.stats().length === 0),
  );

  protected readonly chips = computed(() =>
    categoryChips(this.stats(), this.activeFilter(), this.numbersMissing()),
  );

  protected readonly sections = computed(() =>
    categorySections(this.stats(), this.activeFilter(), (category, mode) =>
      this.pageState(category, mode),
    ),
  );

  protected readonly awaitingNumbers = computed(
    () => this.activeFilter() === ALL_FILTER && this.statsLoading() && this.stats().length === 0,
  );

  protected readonly nothingFound = computed(() => {
    if (this.activeFilter() === ALL_FILTER) {
      return !this.statsLoading() && !this.statsFailed() && this.stats().length === 0;
    }
    return this.sections().every(
      ({ loading, failed, places }) => !loading && !failed && places.length === 0,
    );
  });

  protected readonly emptyMessage = computed(() => {
    const comune = this.comuneFilter.selected();
    if (!comune) return 'Nessun punto di interesse trovato';
    const where = this.activeFilter() === ALL_FILTER ? '' : ' nella categoria selezionata';
    return `Nessun punto di interesse a ${comune.name}${where}`;
  });

  protected readonly announcement = computed(() => {
    if (this.statsLoading() || this.statsFailed()) return '';
    const chosen = this.chips().find(({ filter }) => filter === this.activeFilter());
    const count = chosen?.count ?? 0;
    return `${count} ${count === 1 ? 'risultato' : 'risultati'}`;
  });

  constructor() {
    // An unknown region is left at once, and writing its address would undo that.
    if (!this.region()) return;
    effect(() => this.loadShownPlaces());
    effect(() => this.writeAddress());
  }

  ngOnInit(): void {
    if (!this.region()) {
      // Replaced, or Back would return to the unknown address and be sent on again.
      void this.router.navigate([LANDING_PATH], { replaceUrl: true });
      return;
    }
    this.comuneFilter.load();
    this.loadNumbers();
  }

  // Each of these removes the button that was pressed, which would leave the focus on `body`.
  protected retryNumbers(): void {
    this.loadNumbers();
    this.focusChosenChip();
  }

  protected retryComuni(): void {
    this.comuneFilter.load();
    this.focusChosenChip();
  }

  protected dismissSuggestion(): void {
    this.comuneFilter.dismissSuggestion();
    this.focusChosenChip();
  }

  protected setFilter(filter: CategoryFilter): void {
    this.activeFilter.set(filter);
  }

  protected seeAll(category: PoiCategory): void {
    this.activeFilter.set(category);
    this.focusChosenChip();
    this.scrollable.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected applySuggestion(): void {
    this.comuneFilter.applySuggestion();
    this.focusChosenChip();
  }

  protected removeLocationFilter(): void {
    this.comuneFilter.removeLocationFilter();
    // Not the comune field, which would open the keyboard on a phone.
    this.focusChosenChip();
  }

  protected removeComuneFilter(): void {
    this.comuneFilter.select(null);
    this.focusChosenChip();
  }

  protected removeCategoryFilter(): void {
    this.setFilter(ALL_FILTER);
    this.focusChosenChip();
  }

  protected loadMore(category: PoiCategory): void {
    const state = this.pageState(category, 'paginated');
    if (!state || state.loading || state.failed) return;
    if (state.items.length >= state.total) return;
    this.loadPage(category, state.items.length);
  }

  protected retryCategory({ category, paged, places }: CategorySection): void {
    if (!paged) {
      const comuneId = this.selectedComuneId();
      this.italiapediaService.loadCategoryPreview(this.regionId, comuneId, category);
    } else if (!this.pageState(category, 'paginated')?.loading) {
      this.loadPage(category, places.length);
    }
  }

  protected openChat(): void {
    this.regionService.selectRegion(this.regionId);
    void this.router.navigate(['/']);
  }

  protected openRegionOf(comune: Comune): void {
    void this.router.navigate([LANDING_PATH, comune.regionId], {
      queryParams: { [COMUNE_PARAM]: comune.name.toLowerCase() },
    });
  }

  // The buttons that lead here go away with what they do, which would leave the focus on `body`.
  private focusChosenChip(): void {
    this.categoryChips().focus(this.activeFilter());
  }

  private loadNumbers(): void {
    this.italiapediaService.fetchStats(this.regionId, this.selectedComuneId());
  }

  private selectedComuneId(): string | null {
    return this.comuneFilter.selected()?.id ?? null;
  }

  private pageState(category: PoiCategory, mode: CategoryViewMode) {
    const key = buildCategoryKey(this.regionId, this.selectedComuneId(), category, mode);
    return this.italiapediaService.categoryStore().get(key);
  }

  private loadPage(category: PoiCategory, offset: number): void {
    const comuneId = this.selectedComuneId();
    this.italiapediaService.loadCategoryPage(this.regionId, comuneId, category, offset);
  }

  private loadShownPlaces(): void {
    const chosen = this.activeFilter();
    const comuneId = this.selectedComuneId();
    if (chosen !== ALL_FILTER) {
      // Untracked, here and below: what a load reads on its way must not re-run this effect.
      untracked(() => this.loadMissingList(chosen));
      return;
    }
    const counted = this.stats();
    untracked(() => {
      for (const { category } of counted) {
        this.italiapediaService.loadCategoryPreview(this.regionId, comuneId, category);
      }
    });
  }

  // A list already loaded stays as it is, so that coming back finds all the pages it had.
  private loadMissingList(category: PoiCategory): void {
    const state = this.pageState(category, 'paginated');
    if (!state || (state.failed && state.items.length === 0)) this.loadPage(category, 0);
  }

  private writeAddress(): void {
    const chosen = this.activeFilter();
    // The name the address came with stays in it until it can be looked up.
    const comuneName =
      this.comuneFilter.selected()?.name.toLowerCase() ?? this.comuneFilter.wantedName();
    untracked(() => {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {
          [CATEGORY_PARAM]: chosen === ALL_FILTER ? null : chosen,
          [COMUNE_PARAM]: comuneName,
        },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
  }
}
