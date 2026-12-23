import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatMenuTrigger } from '@angular/material/menu';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';
import { NAV_ITEMS } from '../nav-item';
import { NavigationControlsService } from '../navigation/navigation-controls.service';
import { ThemeMenuComponent } from '../navigation/theme-menu';

/** The full side navigation of windows from 840px. */
@Component({
  selector: 'app-sidebar',
  imports: [MatMenuTrigger, RouterLink, RouterLinkActive, LucideDynamicIcon, ThemeMenuComponent],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  host: { 'data-testid': 'sidebar' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarComponent {
  protected readonly icons = icons;
  protected readonly controls = inject(NavigationControlsService);
  protected readonly navItems = NAV_ITEMS;
}
