import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { SavedItemCategory } from '../../models/saved-item.model';
import { icons } from '../../shared/icons';

/** What each kind of saved place is called, and the icon that stands for it. */
export const SAVED_CATEGORIES: Record<
  SavedItemCategory,
  { label: string; icon: typeof icons.mapPin }
> = {
  RESTAURANT: { label: 'Ristorante', icon: icons.utensils },
  MUSEUM: { label: 'Museo', icon: icons.landmark },
  EVENT: { label: 'Evento', icon: icons.calendar },
  PLACE: { label: 'Luogo', icon: icons.mapPin },
  WINE: { label: 'Vino', icon: icons.wine },
  EXPERIENCE: { label: 'Esperienza', icon: icons.star },
};

/** The coloured label naming a saved place's category. */
@Component({
  selector: 'app-saved-category-badge',
  template: '{{ label() }}',
  styles: `
    :host {
      --badge-color: var(--app-primary-on-tint);
      display: inline-flex;
      padding: 2px 8px;
      border-radius: 9999px;
      background: color-mix(in srgb, var(--badge-color) 10%, var(--mat-sys-surface));
      color: var(--badge-color);
      font: var(--mat-sys-label-small);
    }

    :host(.is-museum) {
      --badge-color: var(--mat-sys-tertiary);
    }

    :host(.is-event) {
      --badge-color: var(--app-gold);
    }

    :host(.is-place) {
      --badge-color: var(--app-success);
    }

    :host(.is-wine) {
      --badge-color: var(--app-info);
    }

    :host(.is-experience) {
      --badge-color: var(--app-warning);
    }
  `,
  host: { '[class]': 'colourClass()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedCategoryBadgeComponent {
  /** The category to name. */
  readonly category = input.required<SavedItemCategory>();

  protected readonly label = computed(() => SAVED_CATEGORIES[this.category()].label);
  protected readonly colourClass = computed(() => `is-${this.category().toLowerCase()}`);
}
