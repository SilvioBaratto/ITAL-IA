import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { HorizontalScrollDirective } from './horizontal-scroll.directive';

const ROW_WIDTH = 300;
const CONTENT_WIDTH = 900;
const FURTHEST = CONTENT_WIDTH - ROW_WIDTH;
const WHEEL_STEP = 100;

@Component({
  imports: [HorizontalScrollDirective],
  template: '<div appHorizontalScroll></div>',
})
class RowHost {}

describe('HorizontalScrollDirective', () => {
  let row: HTMLElement;
  let scrollBy: ReturnType<typeof vi.fn>;

  function resize(contentWidth: number, scrollLeft = 0): void {
    Object.defineProperties(row, {
      scrollWidth: { configurable: true, value: contentWidth },
      clientWidth: { configurable: true, value: ROW_WIDTH },
      scrollLeft: { configurable: true, writable: true, value: scrollLeft },
    });
  }

  /** Turns the wheel over the row, and tells whether the row took it from the page. */
  function turnWheel(init: WheelEventInit): boolean {
    const event = new WheelEvent('wheel', { cancelable: true, ...init });
    row.dispatchEvent(event);
    return event.defaultPrevented;
  }

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(RowHost);
    fixture.detectChanges();
    row = fixture.nativeElement.querySelector('div');
    scrollBy = vi.fn();
    row.scrollBy = scrollBy as typeof row.scrollBy;
  });

  afterEach(() => vi.unstubAllGlobals());

  it('moves sideways with the wheel while it can', () => {
    resize(CONTENT_WIDTH);

    expect(turnWheel({ deltaY: WHEEL_STEP })).toBe(true);

    expect(scrollBy).toHaveBeenCalledWith({ left: WHEEL_STEP, behavior: 'smooth' });
  });

  it.each<[string, number, number, WheelEventInit]>([
    ['its content fits', ROW_WIDTH, 0, { deltaY: WHEEL_STEP }],
    ['it is at its start and the wheel goes back', CONTENT_WIDTH, 0, { deltaY: -WHEEL_STEP }],
    ['it is at its end', CONTENT_WIDTH, FURTHEST, { deltaY: WHEEL_STEP }],
    ['it is a fraction of a pixel short of its end', CONTENT_WIDTH, FURTHEST - 0.5, { deltaY: 1 }],
    ['Ctrl is held to zoom', CONTENT_WIDTH, 0, { deltaY: WHEEL_STEP, ctrlKey: true }],
    ['the gesture is mostly sideways', CONTENT_WIDTH, 0, { deltaX: WHEEL_STEP, deltaY: 4 }],
  ])('leaves the wheel to the browser when %s', (_, contentWidth, scrollLeft, turn) => {
    resize(contentWidth, scrollLeft);

    expect(turnWheel(turn)).toBe(false);

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('offers to be grabbed only while it overflows', () => {
    resize(CONTENT_WIDTH);
    row.dispatchEvent(new MouseEvent('mouseover'));
    expect(row.style.cursor).toBe('grab');

    resize(ROW_WIDTH);
    row.dispatchEvent(new MouseEvent('mouseover'));

    expect(row.style.cursor).toBe('');
  });

  it('snaps again after a press that interrupts a glide', () => {
    resize(CONTENT_WIDTH);
    const press = () => row.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    press();

    press();
    document.dispatchEvent(new MouseEvent('mouseup'));

    expect(row.style.scrollSnapType).toBe('');
  });
});
