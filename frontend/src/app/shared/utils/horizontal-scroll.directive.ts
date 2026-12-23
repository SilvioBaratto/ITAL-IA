import { Directive, ElementRef, inject, NgZone, OnInit, OnDestroy } from '@angular/core';

/** The share of its speed a gliding row keeps from one frame to the next. */
const SPEED_KEPT_PER_FRAME = 0.95;
const MIN_GLIDE_PX_PER_FRAME = 0.5;
const FRAME_MS_AT_60_FPS = 16;
// A hand rarely holds a mouse quite still while clicking.
const DRAG_THRESHOLD_PX = 3;
// Only the last movements tell how fast the row was going when it was let go.
const RELEASE_SAMPLE_COUNT = 3;
const MIN_SAMPLES_FOR_SPEED = 2;
const PRIMARY_BUTTON = 0;

interface PointerSample {
  pageX: number;
  timestamp: number;
}

/**
 * Lets a mouse scroll a container that overflows along the x axis: it shows a thin scrollbar, the
 * vertical wheel moves it sideways, and it can be dragged, gliding on after release. The click that
 * ends a drag does not reach what is under the pointer.
 *
 * Touch screens are left alone, as they swipe such a container natively, without a bar. While the
 * content fits, there is no bar, and the wheel and clicks behave as usual.
 *
 * Usage: `<div appHorizontalScroll>`.
 */
@Directive({ selector: '[appHorizontalScroll]', host: { class: 'scroll-pane' } })
export class HorizontalScrollDirective implements OnInit, OnDestroy {
  private readonly elementRef = inject(ElementRef<HTMLElement>);
  private readonly zone = inject(NgZone);

  private dragging = false;
  private dragStartPageX = 0;
  private dragStartScrollLeft = 0;
  private hasMoved = false;
  private samples: PointerSample[] = [];
  private momentumFrameId: number | null = null;
  private savedSnapType = '';

  ngOnInit(): void {
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const host = this.elementRef.nativeElement;

    this.zone.runOutsideAngular(() => {
      host.addEventListener('wheel', this.onWheel, { passive: false });
      host.addEventListener('mousedown', this.onMouseDown);
      document.addEventListener('mousemove', this.onMouseMove);
      document.addEventListener('mouseup', this.onMouseUp);
      host.addEventListener('click', this.onClick, { capture: true });
    });

    host.style.cursor = 'grab';
  }

  ngOnDestroy(): void {
    this.cancelMomentum();

    const host = this.elementRef.nativeElement;
    host.removeEventListener('wheel', this.onWheel);
    host.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseup', this.onMouseUp);
    host.removeEventListener('click', this.onClick, { capture: true });
  }

  private onWheel = (event: WheelEvent): void => {
    const host = this.elementRef.nativeElement;
    if (host.scrollWidth <= host.clientWidth) return;
    if (event.deltaY === 0) return;

    event.preventDefault();
    host.scrollBy({ left: event.deltaY, behavior: 'smooth' });
  };

  private onMouseDown = (event: MouseEvent): void => {
    if (event.button !== PRIMARY_BUTTON) return;
    // Forgotten even if the content now fits, or the last drag would swallow this click.
    this.hasMoved = false;
    const host = this.elementRef.nativeElement;
    if (host.scrollWidth <= host.clientWidth) return;
    // A press on the scrollbar drags its thumb, which moves against a drag of the content.
    if (event.target === host && event.offsetY >= host.clientHeight) return;

    this.cancelMomentum();

    this.dragging = true;
    this.dragStartPageX = event.pageX;
    this.dragStartScrollLeft = host.scrollLeft;
    this.samples = [{ pageX: event.pageX, timestamp: event.timeStamp }];

    // Disable snap during drag so it does not fight manual scrollLeft writes.
    this.savedSnapType = host.style.scrollSnapType;
    host.style.scrollSnapType = 'none';

    host.style.cursor = 'grabbing';
    host.style.userSelect = 'none';
  };

  private onMouseMove = (event: MouseEvent): void => {
    if (!this.dragging) return;

    const draggedPx = event.pageX - this.dragStartPageX;
    if (Math.abs(draggedPx) > DRAG_THRESHOLD_PX) this.hasMoved = true;

    const host = this.elementRef.nativeElement;
    host.scrollLeft = this.dragStartScrollLeft - draggedPx;

    this.samples.push({ pageX: event.pageX, timestamp: event.timeStamp });
    if (this.samples.length > RELEASE_SAMPLE_COUNT) this.samples.shift();
  };

  private onMouseUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;

    const host = this.elementRef.nativeElement;
    host.style.cursor = 'grab';
    host.style.userSelect = '';

    const speed = this.releaseSpeed();
    if (Math.abs(speed) > MIN_GLIDE_PX_PER_FRAME) {
      this.glide(host, speed);
    } else {
      this.restoreSnap(host);
    }
  };

  private onClick = (event: MouseEvent): void => {
    // A click made with the keyboard has no click count, and cannot be the end of a drag.
    if (this.hasMoved && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  /** In pixels of scrolling per frame. */
  private releaseSpeed(): number {
    if (this.samples.length < MIN_SAMPLES_FOR_SPEED) return 0;

    const oldest = this.samples[0];
    const newest = this.samples[this.samples.length - 1];
    const elapsedMs = newest.timestamp - oldest.timestamp;
    if (elapsedMs === 0) return 0;

    // Reversed, because the content scrolls against the movement of the pointer.
    return ((oldest.pageX - newest.pageX) / elapsedMs) * FRAME_MS_AT_60_FPS;
  }

  private glide(host: HTMLElement, releaseSpeed: number): void {
    let speed = releaseSpeed;

    const glideOneFrame = (): void => {
      speed *= SPEED_KEPT_PER_FRAME;
      host.scrollLeft += speed;

      if (Math.abs(speed) > MIN_GLIDE_PX_PER_FRAME) {
        this.momentumFrameId = requestAnimationFrame(glideOneFrame);
      } else {
        this.momentumFrameId = null;
        // Not sooner: snapping would pull at the row while it is still gliding.
        this.restoreSnap(host);
      }
    };

    this.momentumFrameId = requestAnimationFrame(glideOneFrame);
  }

  private cancelMomentum(): void {
    if (this.momentumFrameId !== null) {
      cancelAnimationFrame(this.momentumFrameId);
      this.momentumFrameId = null;
    }
  }

  private restoreSnap(host: HTMLElement): void {
    host.style.scrollSnapType = this.savedSnapType;
  }
}
