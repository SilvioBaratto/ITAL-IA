import { ChangeDetectionStrategy, Component, inject, input, viewChild } from '@angular/core';
import { MatMenu, MatMenuItem, MenuPositionX } from '@angular/material/menu';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';
import { NavigationControlsService, THEME_CHOICES } from './navigation-controls.service';

/**
 * The menu of theme choices, with the current one checked. A control opens it, or a menu item as a
 * submenu, through `[matMenuTriggerFor]="themeMenu.menu()"`.
 */
@Component({
  selector: 'app-theme-menu',
  imports: [MatMenu, MatMenuItem, LucideDynamicIcon],
  template: `
    <mat-menu [xPosition]="xPosition()">
      @for (choice of choices; track choice.preference) {
        <button
          mat-menu-item
          type="button"
          role="menuitemradio"
          class="theme-choice"
          [attr.aria-checked]="choice.preference === controls.themePreference()"
          (click)="controls.setTheme(choice.preference)"
        >
          <svg matMenuItemIcon [lucideIcon]="icons.check" aria-hidden="true"></svg>
          <span>{{ choice.label }}</span>
        </button>
      }
    </mat-menu>
  `,
  // The items are drawn in an overlay; keeping their room when unchecked keeps the labels in line.
  styles: `
    .theme-choice[aria-checked='false'] svg {
      visibility: hidden;
    }
  `,
  // The menu lives in an overlay, so the element itself must not take a place in its parent.
  host: { hidden: '' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeMenuComponent {
  protected readonly icons = icons;
  protected readonly choices = THEME_CHOICES;
  protected readonly controls = inject(NavigationControlsService);

  /** Which side of its trigger the menu opens towards. */
  readonly xPosition = input<MenuPositionX>('after');
  /** The menu to hand to a trigger. */
  readonly menu = viewChild.required(MatMenu);
}
