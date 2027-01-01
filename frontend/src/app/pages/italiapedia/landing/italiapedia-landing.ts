import {
  Component,
  ChangeDetectionStrategy,
  inject,
  computed,
  effect,
  ElementRef,
  untracked,
  OnInit,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { RegionService } from '../../../services/region.service';
import { ItaliapediaService } from '../../../services/italiapedia.service';
import { GeolocationService } from '../../../services/geolocation.service';
import { RegionCardComponent } from '../../../shared/region-card/region-card';
import { BreadcrumbComponent, BreadcrumbItem } from '../../../shared/breadcrumb/breadcrumb';
import { Region, RegionGroup } from '../../../models/region.model';
import { LucideDynamicIcon } from '@lucide/angular';
import { icons } from '../../../shared/icons';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton';
import { HorizontalScrollDirective } from '../../../shared/utils/horizontal-scroll.directive';
import {
  WindowSizeClass,
  WindowSizeClassService,
} from '../../../shared/layout/window-size-class.service';
import { RememberScrollDirective } from '../remember-scroll';

// Cards of a row in view without scrolling it, whole or in part.
const CARDS_IN_VIEW: Record<WindowSizeClass, number> = {
  compact: 2,
  medium: 3,
  expanded: 4,
  large: 5,
  extraLarge: 5,
};

// Enough placeholders to fill the screen as the four macro-areas would.
const SKELETON_ROW_COUNT = 4;
const SKELETON_CARDS_PER_ROW = 4;

const GROUP_ORDER: RegionGroup[] = ['nord', 'centro', 'sud', 'isole'];

const GROUP_LABELS: Record<RegionGroup, string> = {
  nord: 'Nord',
  centro: 'Centro',
  sud: 'Sud',
  isole: 'Isole',
};

const GROUP_ARIA_LABELS: Record<RegionGroup, string> = {
  nord: 'Regioni del Nord',
  centro: 'Regioni del Centro',
  sud: 'Regioni del Sud',
  isole: 'Isole',
};

/** The regions of one macro-area, with the names the area goes by on screen. */
export interface RegionGroupEntry {
  group: RegionGroup;
  label: string;
  ariaLabel: string;
  regions: Region[];
}

/** The Italiapedia home: the featured region, then every region by macro-area. */
@Component({
  selector: 'app-italiapedia-landing',
  templateUrl: './italiapedia-landing.html',
  styleUrl: './italiapedia-landing.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'scroll-pane', tabindex: '-1' },
  hostDirectives: [RememberScrollDirective],
  imports: [
    RouterLink,
    MatButton,
    MatCard,
    RegionCardComponent,
    BreadcrumbComponent,
    SkeletonComponent,
    LucideDynamicIcon,
    HorizontalScrollDirective,
  ],
})
export class ItaliapediaLandingComponent implements OnInit {
  protected readonly icons = icons;
  protected readonly skeletonRows = Array.from({ length: SKELETON_ROW_COUNT }, (_, row) => row);
  protected readonly skeletonCards = Array.from(
    { length: SKELETON_CARDS_PER_ROW },
    (_, card) => card,
  );
  private readonly regionService = inject(RegionService);
  private readonly italiapediaService = inject(ItaliapediaService);
  private readonly geoService = inject(GeolocationService);
  private readonly titleService = inject(Title);

  // Chosen once: NgOptimizedImage forbids a later change of priority, and the API reorders cards.
  protected readonly priorityRegionIds: ReadonlySet<string> = new Set(
    this.regionService
      .regions()
      .filter((region) => region.group === GROUP_ORDER[0])
      .slice(0, CARDS_IN_VIEW[inject(WindowSizeClassService).current()])
      .map((region) => region.id),
  );

  constructor() {
    // Warm the user's location the moment we know permission is already
    // granted, so clicking through to a region card auto-filters to their
    // comune with no visible delay. Never prompts — `locateIfGranted` is a
    // no-op unless the permission state is 'granted'.
    effect(() => {
      if (this.geoService.permissionState() === 'granted') {
        untracked(() => void this.geoService.locateIfGranted());
      }
    });

    // The featured region can change once the API has said which regions have content.
    effect(() => {
      const regionId = this.featuredRegionId();
      if (regionId) untracked(() => this.italiapediaService.fetchStats(regionId));
    });
  }

  protected readonly loading = this.italiapediaService.statsLoading;

  protected readonly statsError = this.italiapediaService.statsError;

  protected readonly breadcrumbs: BreadcrumbItem[] = [{ label: 'Italiapedia' }];

  protected readonly featuredRegion = computed<Region | null>(() => {
    return this.regionService.regions().find((region) => region.hasKB) ?? null;
  });

  private readonly featuredRegionId = computed(() => this.featuredRegion()?.id ?? null);
  private readonly exploreLink = viewChild<unknown, ElementRef<HTMLAnchorElement>>('explore', {
    read: ElementRef,
  });

  // Counts derive from the `/stats` aggregate (one row per category, with a
  // full region-wide count each) — the same source the region detail page
  // uses. Counting `pois().length` instead capped the hero at the POI fetch's
  // pagination limit (100), so the landing under-reported the real total.
  protected readonly featuredPoiCount = computed(() =>
    this.italiapediaService.stats().reduce((total, { count }) => total + count, 0),
  );

  protected readonly featuredCategoryCount = computed(() => this.italiapediaService.stats().length);

  protected readonly regionGroups = computed<RegionGroupEntry[]>(() => {
    const regions = this.regionService.regions();
    return GROUP_ORDER.map((group) => ({
      group,
      label: GROUP_LABELS[group],
      ariaLabel: GROUP_ARIA_LABELS[group],
      regions: regions.filter((region) => region.group === group),
    })).filter((entry) => entry.regions.length > 0);
  });

  ngOnInit(): void {
    this.titleService.setTitle('Italiapedia');
  }

  protected retryStats(regionId: string): void {
    this.italiapediaService.fetchStats(regionId);
    // The button goes away with the failure it answers, which would leave the focus on `body`.
    this.exploreLink()?.nativeElement.focus({ preventScroll: true });
  }
}
