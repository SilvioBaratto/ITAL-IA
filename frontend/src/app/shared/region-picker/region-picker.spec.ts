import { DOWN_ARROW, ENTER, SPACE, UP_ARROW } from '@angular/cdk/keycodes';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { RegionService } from '../../services/region.service';
import { WindowSizeClass, WindowSizeClassService } from '../layout/window-size-class.service';
import { RegionPickerComponent } from './region-picker';
import { RegionPickerService } from './region-picker.service';

const STORAGE_KEY = 'italia-region';
const PAST_CLOSE_DISTANCE_PX = 120;

describe('RegionPickerComponent', () => {
  let fixture: ComponentFixture<RegionPickerComponent>;
  let element: HTMLElement;
  let close: ReturnType<typeof vi.fn>;

  async function render(
    refToken: Type<unknown> = MatDialogRef,
    closeMethod: 'close' | 'dismiss' = 'close',
  ): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: refToken, useValue: { [closeMethod]: close } },
      ],
    });
    fixture = TestBed.createComponent(RegionPickerComponent);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    close = vi.fn();
  });

  afterEach(() => localStorage.removeItem(STORAGE_KEY));

  const searchField = () => element.querySelector('input')!;
  const options = () => Array.from(element.querySelectorAll<HTMLElement>('[role="option"]'));
  const option = (name: string) => options().find((o) => o.textContent!.includes(name))!;
  const selectedId = () => TestBed.inject(RegionService).selectedRegion().id;

  async function search(query: string): Promise<void> {
    searchField().value = query;
    searchField().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  function press(target: HTMLElement, key: string, keyCode: number): void {
    // Material reads the deprecated `keyCode`, Angular's event filters read `key`.
    target.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true }));
  }

  function swipeDown(): void {
    const title = element.querySelector('h2')!;
    const moves = [
      ['touchstart', 0],
      ['touchmove', PAST_CLOSE_DISTANCE_PX],
      ['touchend', PAST_CLOSE_DISTANCE_PX],
    ] as const;
    for (const [type, clientY] of moves) {
      const touches = [{ clientX: 0, clientY }];
      title.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches }));
    }
  }

  it('lists groups in the order Nord, Centro, Sud, Isole', async () => {
    await render();

    const names = Array.from(element.querySelectorAll('[role="group"]'), (group) =>
      element.querySelector(`#${group.getAttribute('aria-labelledby')}`)!.textContent!.trim(),
    );

    expect(names).toEqual(['Nord', 'Centro', 'Sud', 'Isole']);
  });

  it('filters by name', async () => {
    await render();

    await search('tosc');

    expect(options()).toHaveLength(1);
    expect(options()[0].textContent).toContain('Toscana');
    expect(options()[0].textContent).toContain('In arrivo');
  });

  it('marks only the current region as selected', async () => {
    await render();

    const selected = options().filter((o) => o.getAttribute('aria-selected') === 'true');

    expect(selected).toHaveLength(1);
    expect(selected[0].textContent).toContain('Friuli Venezia Giulia');
    expect(selected[0].textContent).not.toContain('In arrivo');
  });

  it('selects a region without content and closes', async () => {
    await render();

    option('Toscana').click();
    await fixture.whenStable();

    expect(selectedId()).toBe('toscana');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes when the current region is chosen again', async () => {
    await render();

    option('Friuli Venezia Giulia').click();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Enter', 'Enter', ENTER],
    ['Space', ' ', SPACE],
  ])('picks the focused region with %s', async (_name, key, keyCode) => {
    await render();
    option('Lazio').focus();

    press(option('Lazio'), key, keyCode);
    await fixture.whenStable();

    expect(selectedId()).toBe('lazio');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('moves from the search field to the first match with ArrowDown', async () => {
    await render();
    // Friuli stays rendered throughout, so the other options are created anew when the query goes.
    await search('friuli');
    await search('');
    searchField().focus();

    press(searchField(), 'ArrowDown', DOWN_ARROW);

    expect(document.activeElement).toBe(option('Piemonte'));
  });

  it('moves from the search field to the last match with ArrowUp', async () => {
    await render();
    searchField().focus();

    press(searchField(), 'ArrowUp', UP_ARROW);

    expect(document.activeElement).toBe(option('Sardegna'));
  });

  it.each([
    ['toscana ', 'Toscana'],
    ['emilia romagna', 'Emilia-Romagna'],
    ['trentino alto', 'Trentino-Alto Adige'],
    ['d’aosta', "Valle d'Aosta"],
    ['friuli-venezia', 'Friuli Venezia Giulia'],
  ])('finds "%s" whatever its apostrophes, hyphens and spaces', async (query, name) => {
    await render();

    await search(query);

    expect(options()).toHaveLength(1);
    expect(options()[0].textContent).toContain(name);
  });

  it('picks the only match with Enter in the search field', async () => {
    await render();
    await search('tosc');

    press(searchField(), 'Enter', ENTER);

    expect(selectedId()).toBe('toscana');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['several regions', 'ma'],
    ['no region', 'zzz'],
  ])('does nothing on Enter while %s match', async (_matches, query) => {
    await render();
    await search(query);

    press(searchField(), 'Enter', ENTER);

    expect(close).not.toHaveBeenCalled();
  });

  it('says when nothing matches', async () => {
    await render();

    await search('zzz');

    expect(options()).toHaveLength(0);
    expect(element.textContent).toContain('Nessuna regione trovata');
  });

  it('keeps a status region in the page to announce the empty result', async () => {
    await render();
    const status = element.querySelector('[role="status"]')!;
    expect(status.textContent!.trim()).toBe('');

    await search('zzz');

    expect(status.textContent!.trim()).toBe('Nessuna regione trovata');
  });

  it('closes from the button named Chiudi', async () => {
    await render();

    element.querySelector<HTMLButtonElement>('button[aria-label="Chiudi"]')!.click();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('dismisses the bottom sheet it was opened in', async () => {
    await render(MatBottomSheetRef, 'dismiss');

    option('Toscana').click();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes on a swipe down in the bottom sheet', async () => {
    await render(MatBottomSheetRef, 'dismiss');

    swipeDown();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('ignores a swipe in the dialog', async () => {
    await render();

    swipeDown();

    expect(close).not.toHaveBeenCalled();
  });
});

describe('RegionPickerService', () => {
  function openAt(sizeClass: WindowSizeClass) {
    const dialog = { open: vi.fn() };
    const bottomSheet = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: WindowSizeClassService, useValue: { current: signal(sizeClass) } },
        { provide: MatDialog, useValue: dialog },
        { provide: MatBottomSheet, useValue: bottomSheet },
      ],
    });
    TestBed.inject(RegionPickerService).open();
    return { dialog, bottomSheet };
  }

  it('opens a named bottom sheet in a compact window', () => {
    const { dialog, bottomSheet } = openAt('compact');

    expect(bottomSheet.open).toHaveBeenCalledWith(
      RegionPickerComponent,
      expect.objectContaining({ ariaLabel: 'Scegli la regione' }),
    );
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it.each(['medium', 'expanded', 'large', 'extraLarge'] as const)(
    'opens a 420px dialog in a %s window',
    (sizeClass) => {
      const { dialog, bottomSheet } = openAt(sizeClass);

      expect(dialog.open).toHaveBeenCalledWith(
        RegionPickerComponent,
        expect.objectContaining({
          width: '420px',
          maxHeight: '80dvh',
          ariaLabel: 'Scegli la regione',
        }),
      );
      expect(bottomSheet.open).not.toHaveBeenCalled();
    },
  );
});
