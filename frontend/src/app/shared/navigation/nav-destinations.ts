import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { NAV_ITEMS } from '../nav-item';

/**
 * The main destinations as icon-over-label links, in a row. A parent that wants a column sets the
 * flex direction of the `nav` element.
 */
@Component({
  selector: 'nav[appNavDestinations]',
  imports: [RouterLink, RouterLinkActive, LucideDynamicIcon],
  template: `
    @for (item of items; track item.route) {
      <a
        class="destination"
        [routerLink]="item.route"
        routerLinkActive="is-active"
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="{ exact: item.exact }"
      >
        <span class="destination-indicator">
          <svg [lucideIcon]="item.icon" strokeWidth="2" aria-hidden="true"></svg>
        </span>
        <span class="destination-label">{{ item.label }}</span>
      </a>
    }
  `,
  styleUrl: './nav-destinations.scss',
  host: { 'aria-label': 'Navigazione principale' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavDestinationsComponent {
  protected readonly items = NAV_ITEMS;
}
