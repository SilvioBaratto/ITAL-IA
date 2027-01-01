import { NgOptimizedImage, NgTemplateOutlet } from '@angular/common';
import { Component, ChangeDetectionStrategy, input, computed, signal } from '@angular/core';
import { MatCard } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { Region, RegionGroup } from '../../models/region.model';
import { icons } from '../icons';
import { getRegionImageUrl } from '../utils/region-images';

/** Figures a card can show about its region. */
export interface RegionCardStats {
  poiCount?: number;
}

const GROUP_LABELS: Record<RegionGroup, string> = {
  nord: 'Nord Italia',
  centro: 'Centro Italia',
  sud: 'Sud Italia',
  isole: 'Isole',
};

/**
 * A region as a photo card. It links to the region's page only when the region has content;
 * otherwise it is marked as coming soon. A card without a photo to show is tinted instead.
 */
@Component({
  selector: 'app-region-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, NgTemplateOutlet, RouterLink, MatCard, LucideDynamicIcon],
  template: `
    @if (region().hasKB) {
      <a
        class="region-link"
        draggable="false"
        [routerLink]="['/italiapedia', region().id]"
        [attr.aria-label]="linkName()"
      >
        <mat-card
          appearance="outlined"
          class="region-card"
          [class.is-fallback]="!hasPhoto()"
          [attr.data-group]="region().group"
        >
          <ng-container [ngTemplateOutlet]="face" />
        </mat-card>
      </a>
    } @else {
      <mat-card
        appearance="outlined"
        class="region-card is-coming-soon"
        role="group"
        aria-disabled="true"
        tabindex="-1"
        [attr.aria-label]="region().name + ' — In arrivo'"
        [class.is-fallback]="!hasPhoto()"
        [attr.data-group]="region().group"
      >
        <ng-container [ngTemplateOutlet]="face" />
      </mat-card>
    }

    <ng-template #face>
      @if (hasPhoto()) {
        <img
          [ngSrc]="imageUrl()"
          [alt]="region().name"
          [priority]="priority()"
          fill
          draggable="false"
          (error)="showWithoutPhoto()"
        />
        <div class="region-scrim"></div>
      }
      <div class="region-top">
        <svg [lucideIcon]="icons.mapPin" aria-hidden="true"></svg>
        @if (!region().hasKB) {
          <span class="region-soon">In arrivo</span>
        }
      </div>
      <div class="region-text">
        <span class="region-name">{{ region().name }}</span>
        <span class="region-group">{{ groupLabel() }}</span>
        @if (region().hasKB && stats().poiCount !== undefined) {
          <span class="region-count">{{ countLabel() }}</span>
        }
      </div>
    </ng-template>
  `,
  styleUrl: './region-card.scss',
})
export class RegionCardComponent {
  protected readonly icons = icons;
  /** The region shown; `hasKB` decides whether the card is a link. */
  readonly region = input.required<Region>();
  /** Figures to add to the card and to the name of its link. */
  readonly stats = input<RegionCardStats>({});
  /**
   * Fetches the photo ahead of the others, for a card in view as its page opens. It cannot change
   * once the photo is drawn.
   */
  readonly priority = input(false);

  protected readonly groupLabel = computed(() => GROUP_LABELS[this.region().group]);
  protected readonly imageUrl = computed(() => getRegionImageUrl(this.region().id));
  protected readonly countLabel = computed(() => {
    const { poiCount } = this.stats();
    if (poiCount === undefined) return '';
    return `${poiCount} ${poiCount === 1 ? 'luogo' : 'luoghi'}`;
  });
  protected readonly linkName = computed(() => {
    const { name } = this.region();
    const count = this.countLabel();
    return count ? `${name} — ${count}` : name;
  });

  private readonly photoFailed = signal(false);
  protected readonly hasPhoto = computed(() => !this.photoFailed() && this.imageUrl() !== '');

  protected showWithoutPhoto(): void {
    this.photoFailed.set(true);
  }
}
