import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

import { SkeletonComponent } from '../../../shared/skeleton/skeleton';

/** The photo of a place, behind a placeholder until it arrives, and left out when it cannot. */
@Component({
  selector: 'app-poi-cover',
  imports: [SkeletonComponent],
  template: `
    @if (!failed()) {
      <div class="frame">
        @if (loading()) {
          <app-skeleton height="100%" radius="0" />
        }
        <!-- The largest paint of its page, so fetched first and never left for later. -->
        <img
          fetchpriority="high"
          [class.is-loading]="loading()"
          [src]="src()"
          [alt]="name()"
          (load)="loading.set(false)"
          (error)="failed.set(true)"
        />
      </div>
    }
  `,
  styleUrl: './poi-cover.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PoiCoverComponent {
  /** The address of the photo. */
  readonly src = input.required<string>();
  /** What the photo is of, read out in its place. */
  readonly name = input.required<string>();

  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
}
