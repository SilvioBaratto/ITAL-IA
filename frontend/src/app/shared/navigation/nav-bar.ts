import { ChangeDetectionStrategy, Component } from '@angular/core';

import { NavDestinationsComponent } from './nav-destinations';

/** The phone's bottom navigation bar: the destinations and nothing else. */
@Component({
  selector: 'app-nav-bar',
  imports: [NavDestinationsComponent],
  template: `<nav appNavDestinations></nav>`,
  styles: `
    :host {
      display: block;
      flex: none;
      padding-bottom: env(safe-area-inset-bottom);
      border-top: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface-container);
    }
  `,
  // The document is declared English, and the navigation is Italian.
  host: { 'data-testid': 'nav-bar', lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavBarComponent {}
