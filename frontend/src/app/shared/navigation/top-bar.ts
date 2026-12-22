import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';
import { NavigationControlsService } from './navigation-controls.service';

/** The phone's top bar: wordmark, region, new chat and the account menu. */
@Component({
  selector: 'app-top-bar',
  imports: [MatIconButton, MatMenu, MatMenuItem, MatMenuTrigger, RouterLink, LucideDynamicIcon],
  template: `
    <header aria-label="Barra superiore">
      <span class="top-bar-wordmark">ITAL-IA</span>

      <button
        type="button"
        class="top-bar-region"
        [attr.aria-label]="controls.regionButtonLabel()"
        (click)="controls.chooseRegion()"
      >
        <svg [lucideIcon]="icons.mapPin" aria-hidden="true"></svg>
        <span class="top-bar-region-name">{{ controls.regionName() }}</span>
        <svg [lucideIcon]="icons.chevronDown" strokeWidth="2" aria-hidden="true"></svg>
      </button>

      <button matIconButton type="button" aria-label="Nuova chat" (click)="controls.newChat()">
        <svg matButtonIcon [lucideIcon]="icons.plus" aria-hidden="true"></svg>
      </button>

      <button
        matIconButton
        type="button"
        aria-label="Menu account"
        [matMenuTriggerFor]="accountMenu"
      >
        <span class="top-bar-avatar" aria-hidden="true">{{ controls.userInitials() }}</span>
      </button>
    </header>

    <!-- The menu opens in an overlay, outside the host that declares the language. -->
    <mat-menu #accountMenu="matMenu" xPosition="before">
      <a mat-menu-item class="account-menu-item" routerLink="/profile" lang="it">
        <svg matMenuItemIcon [lucideIcon]="icons.user" aria-hidden="true"></svg>
        <span>Profilo</span>
      </a>

      @if (controls.location(); as location) {
        <button
          mat-menu-item
          type="button"
          class="account-menu-item"
          lang="it"
          [class.is-located]="location.hasPosition"
          [disabled]="location.loading"
          (click)="controls.locate()"
        >
          <svg
            matMenuItemIcon
            [lucideIcon]="location.loading ? icons.loader : icons.locate"
            [class]="location.loading ? 'app-spin' : ''"
            aria-hidden="true"
          ></svg>
          <span>{{ location.label }}</span>
        </button>
      }

      <button
        mat-menu-item
        type="button"
        class="account-menu-item"
        lang="it"
        (click)="controls.toggleTheme()"
      >
        <svg
          matMenuItemIcon
          [lucideIcon]="controls.isDark() ? icons.sun : icons.moon"
          aria-hidden="true"
        ></svg>
        <span>{{ controls.themeLabel() }}</span>
      </button>

      <button
        mat-menu-item
        type="button"
        class="account-menu-item"
        lang="it"
        (click)="controls.signOut()"
      >
        <svg matMenuItemIcon [lucideIcon]="icons.logOut" aria-hidden="true"></svg>
        <span>Esci</span>
      </button>
    </mat-menu>
  `,
  styleUrl: './top-bar.scss',
  // The document is declared English, and the navigation is Italian.
  host: { lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopBarComponent {
  protected readonly icons = icons;
  protected readonly controls = inject(NavigationControlsService);
}
