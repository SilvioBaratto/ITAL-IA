import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { inject, Injectable, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

/**
 * Material 3 window size classes: `compact` below 600px, then from 600, 840, 1200 and 1600px.
 */
export type WindowSizeClass = 'compact' | 'medium' | 'expanded' | 'large' | 'extraLarge';

// Widest first, so that the first match wins. Lower bounds only: an upper bound would leave a
// fractional width, such as 839.99px under zoom, in no class. The numbers repeat
// `styles/_breakpoints.scss`, which TypeScript cannot read.
const LOWER_BOUNDS: readonly (readonly [WindowSizeClass, string])[] = [
  ['extraLarge', '(min-width: 1600px)'],
  ['large', '(min-width: 1200px)'],
  ['expanded', '(min-width: 840px)'],
  ['medium', '(min-width: 600px)'],
];

function widestMatch({ breakpoints }: BreakpointState): WindowSizeClass {
  const match = LOWER_BOUNDS.find(([, query]) => breakpoints[query]);
  return match ? match[0] : 'compact';
}

/**
 * Tells which Material 3 window size class the window is in, for the places where the component
 * tree differs by size. Layout that only changes styles belongs in CSS.
 */
@Injectable({ providedIn: 'root' })
export class WindowSizeClassService {
  /** The class of the current window width, updated when the window crosses a breakpoint. */
  readonly current: Signal<WindowSizeClass> = toSignal(
    inject(BreakpointObserver)
      .observe(LOWER_BOUNDS.map(([, query]) => query))
      .pipe(map(widestMatch)),
    { requireSync: true },
  );
}
