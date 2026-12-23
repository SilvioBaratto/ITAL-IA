import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatChip, MatChipAvatar, MatChipRemove, MatChipSet } from '@angular/material/chips';
import { LucideDynamicIcon } from '@lucide/angular';

import { Comune } from '../../../models/comune.model';
import { icons } from '../../../shared/icons';

/**
 * What the page says about where the user is: an offer to filter on their comune, or the comune
 * filter that was taken from it.
 */
@Component({
  selector: 'app-location-notice',
  imports: [
    LucideDynamicIcon,
    MatButton,
    MatChip,
    MatChipAvatar,
    MatChipRemove,
    MatChipSet,
    MatIconButton,
  ],
  templateUrl: './location-notice.html',
  styleUrl: './location-notice.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationNoticeComponent {
  protected readonly icons = icons;

  /** The comune to offer as a filter, if any. */
  readonly suggested = input<Comune | null>(null);
  /** The comune filtered on because the user is there, if any. */
  readonly applied = input<Comune | null>(null);

  /** The offer was accepted. */
  readonly apply = output<void>();
  /** The offer was turned down. */
  readonly dismiss = output<void>();
  /** The filter taken from the location is to be removed. */
  readonly remove = output<void>();
}
