import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SwipeToCloseDirective } from './swipe-to-close.directive';

@Component({
  imports: [SwipeToCloseDirective],
  template: `
    <section>
      <div appSwipeToClose (swipedDown)="countClose()">
        <ul></ul>
      </div>
    </section>
  `,
})
class SheetHost {
  closeCount = 0;

  countClose(): void {
    this.closeCount++;
  }
}

describe('SwipeToCloseDirective', () => {
  let sheet: HTMLElement;
  let wrapper: HTMLElement;
  let list: HTMLElement;
  let sheetHost: SheetHost;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SheetHost);
    fixture.detectChanges();
    sheetHost = fixture.componentInstance;
    wrapper = fixture.nativeElement.querySelector('section');
    sheet = fixture.nativeElement.querySelector('div');
    list = fixture.nativeElement.querySelector('ul');
  });

  function touch(type: string, clientY?: number, clientX = 0, target = sheet): Event {
    const touches = clientY === undefined ? [] : [{ clientX, clientY }];
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches });
    target.dispatchEvent(event);
    return event;
  }

  function drag(fromY: number, toY: number, target = sheet): void {
    touch('touchstart', fromY, 0, target);
    touch('touchmove', toY, 0, target);
    touch('touchend', undefined, 0, target);
  }

  // jsdom lays nothing out, so an element only counts as scrolled if told so.
  function scrollDown(element: HTMLElement): void {
    Object.defineProperty(element, 'scrollTop', { value: 40 });
  }

  it('emits after a 100px drag down', () => {
    drag(0, 100);

    expect(sheetHost.closeCount).toBe(1);
  });

  it('ignores a 50px drag', () => {
    drag(0, 50);

    expect(sheetHost.closeCount).toBe(0);
  });

  it('ignores a drag of exactly 80px', () => {
    drag(0, 80);

    expect(sheetHost.closeCount).toBe(0);
  });

  it('ignores a drag that begins while the host is scrolled down', () => {
    scrollDown(sheet);

    drag(0, 100);

    expect(sheetHost.closeCount).toBe(0);
    expect(sheet.style.transform).toBe('');
  });

  it('ignores a drag while an ancestor of the host is scrolled down', () => {
    scrollDown(wrapper);

    drag(0, 100);

    expect(sheetHost.closeCount).toBe(0);
    expect(sheet.style.transform).toBe('');
  });

  it('ignores a drag on a child of the host that is scrolled down', () => {
    scrollDown(list);

    drag(0, 100, list);

    expect(sheetHost.closeCount).toBe(0);
    expect(sheet.style.transform).toBe('');
  });

  it('emits for a drag that begins on unscrolled content inside the host', () => {
    drag(0, 100, list);

    expect(sheetHost.closeCount).toBe(1);
  });

  it('follows the finger until it lifts', () => {
    touch('touchstart', 200);
    touch('touchmove', 260);
    expect(sheet.style.transform).toBe('translateY(60px)');

    touch('touchend');
    expect(sheet.style.transform).toBe('');
  });

  it('stays where the finger left it after a far enough release', () => {
    drag(200, 300);

    expect(sheet.style.transform).toBe('translateY(100px)');
  });

  it('leaves the bottom sheet surface down after a far enough release', () => {
    wrapper.classList.add('mat-bottom-sheet-container');

    drag(200, 300);

    expect(wrapper.style.translate).toBe('0px 100px');
  });

  it('emits once for a release, even if another finger lifts afterwards', () => {
    drag(0, 100);
    touch('touchend');

    expect(sheetHost.closeCount).toBe(1);
  });

  it('returns to place when a new drag starts after a far enough release', () => {
    drag(0, 100);

    touch('touchstart', 0);

    expect(sheet.style.transform).toBe('');
  });

  it('returns to place when a touch is cancelled after a far enough release', () => {
    drag(0, 100);

    touch('touchcancel');

    expect(sheet.style.transform).toBe('');
  });

  it('keeps the browser from scrolling or refreshing during a downward drag', () => {
    touch('touchstart', 0);

    expect(touch('touchmove', 30).defaultPrevented).toBe(true);
  });

  it('leaves an upward drag to scrolling, even if the finger then comes back down', () => {
    touch('touchstart', 200);
    const upward = touch('touchmove', 150);
    touch('touchmove', 320);
    touch('touchend');

    expect(upward.defaultPrevented).toBe(false);
    expect(sheetHost.closeCount).toBe(0);
  });

  it('leaves a sideways drag to horizontal scrolling', () => {
    touch('touchstart', 0);
    const sideways = touch('touchmove', 10, 60);
    touch('touchmove', 100, 70);
    touch('touchend');

    expect(sideways.defaultPrevented).toBe(false);
    expect(sheetHost.closeCount).toBe(0);
  });

  it('returns to place without emitting when the browser cancels the touch', () => {
    touch('touchstart', 0);
    touch('touchmove', 100);
    touch('touchcancel');

    expect(sheet.style.transform).toBe('');
    expect(sheetHost.closeCount).toBe(0);
  });

  it('moves the surface of an enclosing bottom sheet instead of the host', () => {
    wrapper.classList.add('mat-bottom-sheet-container');

    touch('touchstart', 200);
    touch('touchmove', 260);

    expect(wrapper.style.translate).toBe('0px 60px');
    expect(sheet.style.transform).toBe('');
  });

  it('puts the bottom sheet surface back when the finger lifts', () => {
    wrapper.classList.add('mat-bottom-sheet-container');

    drag(200, 260);

    expect(wrapper.style.translate).toBe('');
  });
});
