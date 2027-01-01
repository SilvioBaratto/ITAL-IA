import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { LucideDynamicIcon } from '@lucide/angular';

import { icons } from '../../../shared/icons';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton';
import { LoadErrorComponent } from './load-error';

// The placeholders take the size of the two number pills to come. The height has to match to the
// pixel, or the numbers' arrival moves a scroll position that Back has just restored.
const PILL_SKELETON_WIDTHS = ['6rem', '7rem'];
// A pill's line of text, its padding and its border.
const PILL_SKELETON_HEIGHT = 'calc(var(--mat-sys-label-medium-line-height) + 10px)';

/** The card that introduces a region: its name, its numbers and the way to the chat about it. */
@Component({
  selector: 'app-region-header',
  imports: [MatButton, MatCard, LucideDynamicIcon, SkeletonComponent, LoadErrorComponent],
  templateUrl: './region-header.html',
  styleUrl: './region-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegionHeaderComponent {
  protected readonly icons = icons;
  protected readonly skeletonWidths = PILL_SKELETON_WIDTHS;
  protected readonly skeletonHeight = PILL_SKELETON_HEIGHT;

  readonly name = input.required<string>();
  readonly placeCount = input.required<number>();
  readonly categoryCount = input.required<number>();
  /** Whether the numbers are on their way. */
  readonly loading = input.required<boolean>();
  /** Whether the numbers could not be loaded. */
  readonly failed = input.required<boolean>();

  /** The numbers were asked for again. */
  readonly retry = output<void>();
  /** The chat about this region was asked for. */
  readonly chat = output<void>();
}
