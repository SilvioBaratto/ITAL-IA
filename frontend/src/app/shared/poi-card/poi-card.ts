import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import { MatCard } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { icons } from '../icons';
import { PointOfInterest } from '../../models/poi.model';

/** A place as a card that links to its page. */
@Component({
  selector: 'app-poi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCard, RouterLink, LucideDynamicIcon],
  template: `
    <!-- Dragging is left to the row the card scrolls in: the browser would drag the link away. -->
    <a draggable="false" [routerLink]="['/italiapedia', regionId(), poi().id]">
      <mat-card appearance="outlined">
        @if (comuneLabel(); as label) {
          <span class="poi-comune">
            <svg [lucideIcon]="icons.mapPin" strokeWidth="2" aria-hidden="true"></svg>
            {{ label }}
          </span>
        }

        <h3>{{ poi().name }}</h3>

        @if (poi().address) {
          <span class="poi-address">{{ poi().address }}</span>
        }

        @if (poi().description) {
          <span class="poi-description">{{ poi().description }}</span>
        }
      </mat-card>
    </a>
  `,
  styleUrl: './poi-card.scss',
})
export class PoiCardComponent {
  protected readonly icons = icons;
  /** The place shown; its comune names the badge and gives the region of the link. */
  readonly poi = input.required<PointOfInterest>();

  // The province code tells apart comuni that share a name.
  protected readonly comuneLabel = computed(() => {
    const comune = this.poi().comune;
    if (!comune?.name) return null;
    return comune.province ? `${comune.name} (${comune.province})` : comune.name;
  });

  // A place reaches its region only through its comune. Without one the link is broken, which shows
  // the backend's omission better than a crash would.
  protected readonly regionId = computed(() => this.poi().comune?.regionId ?? '');
}
