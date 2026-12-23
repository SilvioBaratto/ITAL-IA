import { Directive, ElementRef, inject, output } from '@angular/core';

const CLOSE_DISTANCE_PX = 80;

// The scroller that the finger would move can be inside the host, such as a list, or around it,
// such as the bottom sheet container.
function isInScrolledContent(touched: EventTarget | null): boolean {
  for (let element = touched as Element | null; element; element = element.parentElement) {
    if (element.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Lets a sheet be dismissed by dragging it down, the host following the finger. Inside a
 * `MatBottomSheet` the whole sheet surface follows it instead.
 *
 * A swipe through content that is scrolled down scrolls it instead. This holds for a scroller
 * inside or around the host, so the host need not be the element that scrolls.
 */
@Directive({
  selector: '[appSwipeToClose]',
  host: {
    '(touchstart)': 'startDrag($event)',
    '(touchmove)': 'followDrag($event)',
    '(touchend)': 'finishDrag()',
    '(touchcancel)': 'abandonDrag()',
  },
})
export class SwipeToCloseDirective {
  /**
   * Fires on release of a drag that went more than 80px down and began with nothing scrolled down,
   * from the touched element up to the document. The host stays where the finger left it, so the
   * consumer is expected to close it; a new or cancelled touch puts it back.
   */
  readonly swipedDown = output<void>();

  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private origin: { x: number; y: number } | null = null;
  private distance = 0;

  protected startDrag(event: TouchEvent): void {
    this.abandonDrag();
    if (isInScrolledContent(event.target)) return;
    const { clientX, clientY } = event.touches[0];
    this.origin = { x: clientX, y: clientY };
  }

  protected followDrag(event: TouchEvent): void {
    if (!this.origin) return;
    const { clientX, clientY } = event.touches[0];
    const downwards = clientY - this.origin.y;
    // A gesture that opens sideways or upwards is a scroll, and stays one until the finger lifts.
    if (this.distance === 0 && downwards < Math.abs(clientX - this.origin.x)) {
      this.origin = null;
      return;
    }
    this.moveTo(Math.max(0, downwards));
    // Otherwise the browser scrolls, bounces or pulls to refresh underneath the moving host.
    if (this.distance > 0 && event.cancelable) event.preventDefault();
  }

  protected finishDrag(): void {
    if (this.distance <= CLOSE_DISTANCE_PX) {
      this.abandonDrag();
      return;
    }
    // The position is kept for the exit animation to start from. Zeroing the distance alone keeps a
    // second finger lifting from emitting again.
    this.origin = null;
    this.distance = 0;
    this.swipedDown.emit();
  }

  protected abandonDrag(): void {
    this.origin = null;
    this.moveTo(0);
  }

  private moveTo(distance: number): void {
    this.distance = distance;
    const sheetSurface = this.element.closest<HTMLElement>('.mat-bottom-sheet-container');
    if (sheetSurface) {
      // Not `transform`: the container's enter animation goes on filling it, and an animated value
      // outranks an inline style.
      sheetSurface.style.translate = distance ? `0 ${distance}px` : '';
      return;
    }
    this.element.style.transform = distance ? `translateY(${distance}px)` : '';
  }
}
