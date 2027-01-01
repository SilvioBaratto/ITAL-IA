import { afterNextRender, Directive, ElementRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';

/** How far down each page was when it was last left, by its address. */
@Injectable({ providedIn: 'root' })
export class LeftScrollPositions {
  readonly byUrl = new Map<string, number>();
}

/**
 * Opens a page that Back or Forward returns to as far down as it was left. Goes on the element that
 * scrolls the page, which has to draw on its first render all that it showed when it was left.
 */
@Directive()
export class RememberScrollDirective {
  constructor() {
    const router = inject(Router);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const positions = inject(LeftScrollPositions).byUrl;

    const navigation = router.currentNavigation();
    if (navigation?.trigger === 'popstate') {
      const address = router.serializeUrl(navigation.finalUrl ?? navigation.extractedUrl);
      const leftAt = positions.get(address) ?? 0;
      afterNextRender(() => (host.scrollTop = leftAt));
    }

    // Read as a navigation starts: by the time the page is destroyed its element is detached.
    router.events
      .pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => positions.set(router.url, host.scrollTop));
  }
}
