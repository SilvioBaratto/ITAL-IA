import { Directive, ElementRef, inject, output } from '@angular/core';

const CLOSE_DISTANCE_PX = 80;

/**
 * Lets a sheet be dismissed by dragging it down, the host following the finger.
 *
 * Put it on the element that scrolls: only the host's own scroll position is checked, so on a
 * wrapper a swipe through scrolled content would close the sheet instead of scrolling it.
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
   * Fires on release of a drag that went more than 80px down and began with the host scrolled to
   * the top.
   */
  readonly swipedDown = output<void>();

  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private origin: { x: number; y: number } | null = null;
  private distance = 0;

  protected startDrag(event: TouchEvent): void {
    this.abandonDrag();
    if (this.element.scrollTop > 0) return;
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
    const isFarEnough = this.distance > CLOSE_DISTANCE_PX;
    this.abandonDrag();
    if (isFarEnough) this.swipedDown.emit();
  }

  protected abandonDrag(): void {
    this.origin = null;
    this.moveTo(0);
  }

  private moveTo(distance: number): void {
    this.distance = distance;
    this.element.style.transform = distance ? `translateY(${distance}px)` : '';
  }
}
