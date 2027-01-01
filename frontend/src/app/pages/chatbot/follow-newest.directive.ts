import { afterRenderEffect, Directive, ElementRef, inject, input } from '@angular/core';

// How far from its end a scrolled list may be and still count as there, on a zoomed screen.
const SCROLL_ROUNDING_PX = 1;
const RESUME_WITHIN_PX = 48;

/**
 * Keeps a scrolling list at its end while what it holds grows, for as long as the reader is there:
 * scrolling up lets go, coming back near the end takes hold again, and so does a new newest entry.
 * An empty list is shown from its top. The list's first child is what holds the entries.
 */
@Directive({
  selector: '[appFollowNewest]',
  host: { '(scroll)': 'trackReader()' },
})
export class FollowNewestDirective {
  /** Tells the newest entry from the one before it; nothing while the list has no entries. */
  readonly newest = input.required<string | undefined>({ alias: 'appFollowNewest' });

  private readonly list: HTMLElement = inject(ElementRef).nativeElement;
  private following = true;
  private lastScrollTop = 0;

  constructor() {
    afterRenderEffect((onCleanup) => {
      if (!this.newest()) {
        this.list.scrollTop = 0;
        return;
      }
      this.following = true;
      this.scrollToEnd();
      // Sizes change with each part of an answer, and later, when its pictures load. The list
      // itself shrinks when the composer under it grows or a keyboard opens.
      const observer = new ResizeObserver(() => this.keepToEnd());
      observer.observe(this.list);
      if (this.list.firstElementChild) observer.observe(this.list.firstElementChild);
      onCleanup(() => observer.disconnect());
    });
  }

  protected trackReader(): void {
    if (this.hasScrolledUp()) {
      this.following = false;
    } else if (this.distanceFromEnd() <= RESUME_WITHIN_PX) {
      this.following = true;
    }
    this.lastScrollTop = this.list.scrollTop;
  }

  private keepToEnd(): void {
    // A scroll up whose event is still to come counts too: growing content must not undo it.
    if (this.hasScrolledUp()) this.following = false;
    if (this.following) this.scrollToEnd();
  }

  private scrollToEnd(): void {
    this.list.scrollTop = this.list.scrollHeight;
    this.lastScrollTop = this.list.scrollTop;
  }

  // A list that shrinks is moved up too, but stays at its end.
  private hasScrolledUp(): boolean {
    return this.list.scrollTop < this.lastScrollTop && this.distanceFromEnd() > SCROLL_ROUNDING_PX;
  }

  private distanceFromEnd(): number {
    return this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight;
  }
}
