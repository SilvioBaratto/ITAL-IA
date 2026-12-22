import { DOCUMENT, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** Read by the snack bar's rule in `theme.scss`. */
const CLEARANCE_PROPERTY = '--app-notice-clearance';

/**
 * Marks an element docked at the bottom of a page, so that notices are drawn above it instead of
 * over it. At most one such element may exist at a time.
 */
@Directive({ selector: '[appNoticeClearance]' })
export class NoticeClearanceDirective {
  constructor() {
    // Missing in the unit tests' DOM.
    if (typeof ResizeObserver === 'undefined') return;

    const dock = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const rootStyle = inject(DOCUMENT).documentElement.style;
    const observer = new ResizeObserver(() =>
      rootStyle.setProperty(CLEARANCE_PROPERTY, `${dock.offsetHeight}px`),
    );
    observer.observe(dock, { box: 'border-box' });

    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      rootStyle.removeProperty(CLEARANCE_PROPERTY);
    });
  }
}
