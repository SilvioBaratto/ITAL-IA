import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { ChatActionsService } from '../../../services/chat-actions.service';
import { RegionService } from '../../../services/region.service';
import { BreadcrumbComponent, BreadcrumbItem } from '../../../shared/breadcrumb/breadcrumb';
import { icons } from '../../../shared/icons';
import { WindowSizeClassService } from '../../../shared/layout/window-size-class.service';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton';
import { NoticeClearanceDirective } from '../../../shared/toast/notice-clearance.directive';
import { getCategoryBadgeConfig } from '../../../shared/utils/category-badge';
import { LoadErrorComponent } from '../region/load-error';
import { PoiActionsComponent } from './poi-actions';
import { PoiBookmarkService } from './poi-bookmark.service';
import { PoiCoverComponent } from './poi-cover';
import { PoiDetailService } from './poi-detail.service';
import { PoiSimilarComponent } from './poi-similar';

const LANDING_PATH = '/italiapedia';

// The blocks that stand for the parts of the page while the place is on its way.
const PLACEHOLDERS = [
  { part: 'breadcrumb', width: '60%', height: '0.75rem' },
  { part: 'badge', width: '5rem', height: '1.5rem' },
  { part: 'name', width: '75%', height: '2rem' },
  { part: 'address', width: '50%', height: '1rem' },
  { part: 'photo', width: '100%', height: '14rem' },
  { part: 'description', width: '100%', height: '8rem' },
];

/** The guide to one place: what it is, how to reach it, and the places like it. */
@Component({
  selector: 'app-italiapedia-poi',
  templateUrl: './italiapedia-poi.html',
  styleUrl: './italiapedia-poi.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The document is declared English, and the page is Italian.
  host: { lang: 'it', class: 'scroll-pane' },
  providers: [PoiBookmarkService, PoiDetailService],
  imports: [
    BreadcrumbComponent,
    LoadErrorComponent,
    LucideDynamicIcon,
    MatButton,
    MatCard,
    NoticeClearanceDirective,
    PoiActionsComponent,
    PoiCoverComponent,
    PoiSimilarComponent,
    SkeletonComponent,
  ],
})
export class ItaliapediaPoiComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly regionService = inject(RegionService);
  private readonly chatActions = inject(ChatActionsService);
  private readonly detail = inject(PoiDetailService);
  private readonly bookmark = inject(PoiBookmarkService);
  private readonly windowSizeClass = inject(WindowSizeClassService).current;
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  private readonly poiId = this.params.get('poiId') ?? '';
  private readonly regionId = this.params.get('regionId') ?? '';

  protected readonly icons = icons;
  protected readonly placeholders = PLACEHOLDERS;
  protected readonly place = this.detail.place;
  protected readonly placeFailed = this.detail.placeFailed;
  protected readonly similar = this.detail.similar;
  protected readonly similarFailed = this.detail.similarFailed;

  /** Whether the actions are a bar at the bottom of the screen, as on phones. */
  protected readonly docked = computed(() => this.windowSizeClass() === 'compact');

  private readonly region = computed(() =>
    this.regionService.regions().find((region) => region.id === this.regionId),
  );

  protected readonly regionName = computed(() => this.region()?.name ?? '');

  protected readonly badge = computed(() => {
    const place = this.place();
    return place ? getCategoryBadgeConfig(place.category) : undefined;
  });

  protected readonly breadcrumbs = computed<BreadcrumbItem[]>(() => [
    { label: 'Italiapedia', route: LANDING_PATH },
    { label: this.region()?.name ?? 'Regione', route: `${LANDING_PATH}/${this.regionId}` },
    { label: this.badge()?.label ?? this.place()?.name ?? '' },
  ]);

  protected readonly saved = computed(() => {
    const place = this.place();
    const region = this.region();
    return !!place && !!region && this.bookmark.isSaved(place, region.id);
  });

  protected readonly chatPrompt = computed(
    () => `Parlami di ${this.place()?.name} a ${this.regionName()}`,
  );

  ngOnInit(): void {
    if (!this.poiId || !this.regionId) {
      void this.router.navigate([LANDING_PATH]);
      return;
    }
    this.load();
  }

  protected load(): void {
    this.detail.loadPlace(this.poiId);
    this.loadSimilar();
  }

  protected loadSimilar(): void {
    this.detail.loadSimilar(this.poiId);
  }

  protected toggleSave(): void {
    const place = this.place();
    const region = this.region();
    if (place && region) this.bookmark.toggle(place, region.id);
  }

  // The question is left in the composer for the user to send.
  protected openInChat(): void {
    this.chatActions.draft.set(this.chatPrompt());
    void this.router.navigate(['/']);
  }
}
