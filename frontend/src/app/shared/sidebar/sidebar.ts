import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../icons';
import { NAV_ITEMS } from '../nav-item';
import { NavigationControlsService } from '../navigation/navigation-controls.service';

/** The full side navigation of windows from 840px. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, LucideDynamicIcon],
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
