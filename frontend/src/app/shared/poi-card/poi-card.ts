import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import { MatCard } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { icons } from '../icons';
import { PointOfInterest } from '../../models/poi.model';

// Numbers the cards, so that each can point at its own text by id.
let cardCount = 0;

/** A place as a card that links to its page, named by the place and its comune. */
@Component({
  selector: 'app-poi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCard, RouterLink, LucideDynamicIcon],
  template: `
    <!-- Dragging is left to the row the card scrolls in: the browser would drag the link away. -->
    <!-- Without these two the link would be named by all the card's text, clamped lines too. -->
    <a
      draggable="false"
      [routerLink]="['/italiapedia', regionId(), poi().id]"
      [attr.aria-labelledby]="nameIds()"
      [attr.aria-describedby]="descriptionIds()"
    >
      <mat-card appearance="outlined">
        @if (comuneLabel(); as label) {
          <span class="poi-comune" [id]="id + '-comune'">
            <svg [lucideIcon]="icons.mapPin" strokeWidth="2" aria-hidden="true"></svg>
            {{ label }}
          </span>
        }

        <h3 [id]="id + '-name'">{{ poi().name }}</h3>

        @if (poi().address) {
          <span class="poi-address" [id]="id + '-address'">{{ poi().address }}</span>
        }

        @if (poi().description) {
          <span class="poi-description" [id]="id + '-description'">{{ poi().description }}</span>
        }
      </mat-card>
    </a>
  `,
  styleUrl: './poi-card.scss',
})
export class PoiCardComponent {
  protected readonly icons = icons;
  protected readonly id = `poi-card-${cardCount++}`;
  /** The place shown; its comune names the badge and gives the region of the link. */
  readonly poi = input.required<PointOfInterest>();

  protected readonly nameIds = computed(() =>
    this.idsOf({ name: true, comune: this.comuneLabel() }),
  );
  protected readonly descriptionIds = computed(() => {
    const { address, description } = this.poi();
    return this.idsOf({ address, description });
  });

  // The province code tells apart comuni that share a name.
  protected readonly comuneLabel = computed(() => {
    const comune = this.poi().comune;
    if (!comune?.name) return null;
    return comune.province ? `${comune.name} (${comune.province})` : comune.name;
  });

  // A place reaches its region only through its comune. Without one the link is broken, which shows
  // the backend's omission better than a crash would.
  protected readonly regionId = computed(() => this.poi().comune?.regionId ?? '');

  /** The ids of the parts that the card has, or `null` when it has none of them. */
  private idsOf(parts: Record<string, unknown>): string | null {
    const ids = Object.keys(parts)
      .filter((part) => parts[part])
      .map((part) => `${this.id}-${part}`);
    return ids.length > 0 ? ids.join(' ') : null;
  }
}
