import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { PointOfInterest } from '../../../models/poi.model';
import { SavedItemsService } from '../../../services/saved-items.service';
import { icons } from '../../../shared/icons';

/**
 * What can be done with a place: opening its map or website and bookmarking it. With the class
 * `is-docked` it is a bar that stays at the bottom of the screen.
 */
@Component({
  selector: 'app-poi-actions',
  imports: [MatButton, LucideDynamicIcon],
  templateUrl: './poi-actions.html',
  styleUrl: './poi-actions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', 'aria-label': 'Azioni' },
})
export class PoiActionsComponent {
  protected readonly icons = icons;
  // Until the saved places are known the bookmark cannot tell saving from overwriting.
  protected readonly bookmarkReady = inject(SavedItemsService).loaded;

  /** The place acted on; a link it has no address for is left out. */
  readonly place = input.required<PointOfInterest>();
  /** Whether the place is bookmarked. */
  readonly saved = input.required<boolean>();
  /** The bookmark button was pressed. */
  readonly saveToggled = output<void>();
}
