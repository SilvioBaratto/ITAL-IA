import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SkeletonComponent } from './skeleton';

describe('SkeletonComponent', () => {
  async function render(inputs: Record<string, string> = {}): Promise<HTMLElement> {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SkeletonComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  it('hides the skeleton from assistive technology', async () => {
    const host = await render();

    expect(host.getAttribute('aria-hidden')).toBe('true');
  });

  it('takes the size and corner radius it is given', async () => {
    const host = await render({ width: '6rem', height: '2rem', radius: '9999px' });

    expect(host.style.width).toBe('6rem');
    expect(host.style.height).toBe('2rem');
    expect(host.style.borderRadius).toBe('9999px');
  });

  it('fills the line with one row of text height by default', async () => {
    const host = await render();

    expect(host.style.width).toBe('100%');
    expect(host.style.height).toBe('1rem');
  });
});
