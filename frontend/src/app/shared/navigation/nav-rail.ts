import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatFabButton, MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';
import { NavDestinationsComponent } from './nav-destinations';
import { NavigationControlsService } from './navigation-controls.service';

/**
 * The narrow side navigation of a medium window: new chat, the destinations, then region,
 * location, theme and profile at the bottom.
 */
@Component({
  selector: 'app-nav-rail',
  imports: [
    MatFabButton,
    MatIconButton,
    MatTooltip,
    RouterLink,
    RouterLinkActive,
    LucideDynamicIcon,
    NavDestinationsComponent,
  ],
  template: `
    <button
      matFab
      type="button"
      class="rail-new-chat"
      aria-label="Nuova chat"
      matTooltip="Nuova chat"
      matTooltipPosition="after"
      (click)="controls.newChat()"
    >
      <svg matButtonIcon [lucideIcon]="icons.plus" strokeWidth="2" aria-hidden="true"></svg>
    </button>

    <nav appNavDestinations></nav>

    <div class="rail-controls">
      <button
        matIconButton
        type="button"
        [attr.aria-label]="controls.regionButtonLabel()"
        [matTooltip]="controls.regionName()"
        matTooltipPosition="after"
        (click)="controls.chooseRegion()"
      >
        <svg matButtonIcon [lucideIcon]="icons.mapPin" aria-hidden="true"></svg>
      </button>

      @if (controls.location(); as location) {
        <button
          matIconButton
          type="button"
          [class.is-located]="location.hasPosition"
          [disabled]="location.loading"
          [attr.aria-label]="location.label"
          [matTooltip]="location.label"
          matTooltipPosition="after"
          (click)="controls.locate()"
        >
          <svg
            matButtonIcon
            [lucideIcon]="location.loading ? icons.loader : icons.locate"
            [class]="location.loading ? 'app-spin' : ''"
            aria-hidden="true"
          ></svg>
        </button>
      }

      <button
        matIconButton
        type="button"
        [attr.aria-label]="controls.themeLabel()"
        [matTooltip]="controls.themeLabel()"
        matTooltipPosition="after"
        (click)="controls.toggleTheme()"
      >
        <svg
          matButtonIcon
          [lucideIcon]="controls.isDark() ? icons.sun : icons.moon"
          aria-hidden="true"
        ></svg>
      </button>

      <a
        matIconButton
        routerLink="/profile"
        routerLinkActive="is-active"
        ariaCurrentWhenActive="page"
        aria-label="Profilo"
        matTooltip="Profilo"
        matTooltipPosition="after"
      >
        <span class="rail-avatar" aria-hidden="true">{{ controls.userInitials() }}</span>
      </a>
    </div>
  `,
  styleUrl: './nav-rail.scss',
  // The document is declared English, and the navigation is Italian.
  host: { 'data-testid': 'nav-rail', lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavRailComponent {
  protected readonly icons = icons;
  protected readonly controls = inject(NavigationControlsService);
}
