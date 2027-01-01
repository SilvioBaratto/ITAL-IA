import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FollowNewestDirective } from './follow-newest.directive';

const VIEW_HEIGHT = 400;
const START_HEIGHT = 1000;
const ANOTHER_PART = 200;

@Component({
  imports: [FollowNewestDirective],
  template: `<div [appFollowNewest]="newest()"><div></div></div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly newest = signal<string | undefined>(undefined);
}

describe('FollowNewestDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let list: HTMLElement;
  let contentHeight: number;
  let scrollTop: number;
  let resize: () => void;

  const end = () => contentHeight - VIEW_HEIGHT;

  class FakeResizeObserver {
    constructor(callback: () => void) {
      resize = callback;
    }

    observe(): void {}

    disconnect(): void {}
  }

  // jsdom lays nothing out, so the list's sizes and scrolling are faked.
  function fakeScrolling(element: HTMLElement): void {
    Object.defineProperties(element, {
      scrollHeight: { get: () => contentHeight },
      clientHeight: { get: () => VIEW_HEIGHT },
      scrollTop: {
        get: () => scrollTop,
        set: (top: number) => (scrollTop = Math.max(0, Math.min(top, end()))),
      },
    });
  }

  async function show(newest: string | undefined): Promise<void> {
    fixture.componentInstance.newest.set(newest);
    await fixture.whenStable();
  }

  function grow(): void {
    contentHeight += ANOTHER_PART;
    resize();
  }

  function readerScrollsTo(top: number): void {
    scrollTop = top;
    list.dispatchEvent(new Event('scroll'));
  }

  beforeEach(async () => {
    contentHeight = START_HEIGHT;
    scrollTop = 0;
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    list = fixture.nativeElement.firstElementChild;
    fakeScrolling(list);
    await show('first');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('goes to the end for the first entry, and stays there as it grows', () => {
    expect(scrollTop).toBe(end());

    grow();

    expect(scrollTop).toBe(end());
  });

  it('leaves a reader who scrolled up where they are', () => {
    readerScrollsTo(100);

    grow();

    expect(scrollTop).toBe(100);
  });

  it('leaves them there when the content grows before the scroll is heard of', () => {
    scrollTop = 100;

    grow();

    expect(scrollTop).toBe(100);
  });

  it('takes hold again once the reader is back near the end', () => {
    readerScrollsTo(100);
    readerScrollsTo(end() - 30);

    grow();

    expect(scrollTop).toBe(end());
  });

  it('brings the list to its end for a new newest entry', async () => {
    readerScrollsTo(100);

    await show('second');

    expect(scrollTop).toBe(end());
  });

  it('shows an emptied list from its top', async () => {
    await show(undefined);

    expect(scrollTop).toBe(0);
  });
});
