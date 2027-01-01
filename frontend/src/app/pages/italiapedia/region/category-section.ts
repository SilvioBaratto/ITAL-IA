import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnChanges,
  output,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { LucideDynamicIcon } from '@lucide/angular';

import { TUTTI_PREVIEW_SIZE } from '../../../services/italiapedia.service';
import { icons } from '../../../shared/icons';
import { PoiCardComponent } from '../../../shared/poi-card/poi-card';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton';
import { BUTTON_SPINNER_DIAMETER } from '../../../shared/utils/button-spinner';
import { OnVisibleDirective } from '../../../shared/utils/on-visible.directive';
import { CategorySection } from './category-sections';
import { LoadErrorComponent } from './load-error';

/** The height of the placeholder that stands for a place card on its way. */
export const CARD_SKELETON_HEIGHT = '10rem';

/** The places of one category: a preview of them, or all of them a page at a time. */
@Component({
  selector: 'app-category-section',
  imports: [
    LucideDynamicIcon,
    MatButton,
    MatProgressSpinner,
    PoiCardComponent,
    SkeletonComponent,
    OnVisibleDirective,
    LoadErrorComponent,
  ],
  templateUrl: './category-section.html',
  styleUrl: './category-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'region',
    tabindex: '-1',
    '[id]': "'cat-' + section().category",
    '[attr.aria-label]': 'section().label',
  },
})
export class CategorySectionComponent implements OnChanges {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly icons = icons;
  protected readonly spinnerDiameter = BUTTON_SPINNER_DIAMETER;
  protected readonly cardSkeletonHeight = CARD_SKELETON_HEIGHT;
  protected readonly skeletonCards = Array.from({ length: TUTTI_PREVIEW_SIZE }, (_, card) => card);

  readonly section = input.required<CategorySection>();

  /** The whole category was asked for. */
  readonly seeAll = output<void>();
  /** The next page was asked for, by the button or by scrolling to it. */
  readonly loadMore = output<void>();
  /** The places that failed to load were asked for again. */
  readonly retry = output<void>();

  protected readonly offersAll = computed(() => {
    const { paged, count } = this.section();
    return !paged && count > TUTTI_PREVIEW_SIZE;
  });

  protected readonly hasMore = computed(() => {
    const { paged, places, total } = this.section();
    return paged && places.length > 0 && places.length < total;
  });

  protected readonly failure = computed(() =>
    this.section().places.length > 0
      ? 'Impossibile caricare altri luoghi'
      : 'Impossibile caricare i luoghi di questa categoria',
  );

  // The last page takes "Carica altri" away and a retry its own button, either of which may have
  // the focus. Angular calls this before it draws the change, while the button is still there.
  ngOnChanges(): void {
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !this.host.contains(focused)) return;
    afterNextRender(
      () => {
        if (!focused.isConnected) this.host.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
