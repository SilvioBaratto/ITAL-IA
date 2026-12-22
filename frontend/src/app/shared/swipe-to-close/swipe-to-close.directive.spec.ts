import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SwipeToCloseDirective } from './swipe-to-close.directive';

@Component({
  imports: [SwipeToCloseDirective],
  template: `<div appSwipeToClose (swipedDown)="countClose()"></div>`,
})
class SheetHost {
  closeCount = 0;

  countClose(): void {
    this.closeCount++;
  }
}

describe('SwipeToCloseDirective', () => {
  let sheet: HTMLElement;
  let sheetHost: SheetHost;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SheetHost);
    fixture.detectChanges();
    sheetHost = fixture.componentInstance;
    sheet = fixture.nativeElement.querySelector('div');
  });

  function touch(type: string, clientY?: number, clientX = 0): Event {
    const touches = clientY === undefined ? [] : [{ clientX, clientY }];
    const event = Object.assign(new Event(type, { cancelable: true }), { touches });
    sheet.dispatchEvent(event);
    return event;
  }

  function drag(fromY: number, toY: number): void {
    touch('touchstart', fromY);
    touch('touchmove', toY);
    touch('touchend');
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

  it('ignores a drag that begins while the content is scrolled down', () => {
    Object.defineProperty(sheet, 'scrollTop', { value: 40 });

    drag(0, 100);

    expect(sheetHost.closeCount).toBe(0);
    expect(sheet.style.transform).toBe('');
  });

  it('follows the finger until it lifts', () => {
    touch('touchstart', 200);
    touch('touchmove', 260);
    expect(sheet.style.transform).toBe('translateY(60px)');

    touch('touchend');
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
});
