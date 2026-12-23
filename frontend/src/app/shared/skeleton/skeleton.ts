import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Placeholder block for content that is still loading. It is hidden from assistive technology, so
 * the loading state has to be announced by the container that holds it.
 */
@Component({
  selector: 'app-skeleton',
  template: '',
  styles: `
    :host {
      display: block;
      background: linear-gradient(
        90deg,
        var(--mat-sys-surface-container-highest) 25%,
        var(--mat-sys-outline-variant) 50%,
        var(--mat-sys-surface-container-highest) 75%
      );
      background-size: 200% 100%;
    }

    @media (prefers-reduced-motion: no-preference) {
      :host {
        animation: shimmer 1.5s infinite;
      }
    }

    @keyframes shimmer {
      from {
        background-position: 200% 0;
      }

      to {
        background-position: -200% 0;
      }
    }
  `,
  host: {
    'aria-hidden': 'true',
    '[style.width]': 'width()',
    '[style.height]': 'height()',
    '[style.border-radius]': 'radius()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkeletonComponent {
  /** Width as a CSS length; the full line unless given. */
  readonly width = input('100%');
  /** Height as a CSS length; one row of text unless given. */
  readonly height = input('1rem');
  /** CSS corner radius; pass a large one, such as `9999px`, for a pill. */
  readonly radius = input('var(--mat-sys-corner-extra-small)');
}
