import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Comune } from '../../models/comune.model';
import { ComuneComboboxComponent } from './comune-combobox';

const UDINE: Comune = {
  id: 'comune-udine',
  name: 'Udine',
  province: 'UD',
  regionId: 'friuli-venezia-giulia',
  latitude: 46.07,
  longitude: 13.23,
};

describe('ComuneComboboxComponent', () => {
  let fixture: ComponentFixture<ComuneComboboxComponent>;
  let field: HTMLInputElement;

  async function render(inputs: Record<string, unknown>): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(ComuneComboboxComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    field = fixture.nativeElement.querySelector('input');
  }

  async function type(text: string): Promise<void> {
    field.focus();
    field.dispatchEvent(new Event('focusin'));
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function tabAway(): Promise<void> {
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', keyCode: 9 }));
    await fixture.whenStable();
  }

  const offered = () =>
    Array.from(document.querySelectorAll('mat-option'), (option) => option.textContent!.trim());

  it.each<[Comune | null, string]>([
    [UDINE, 'Udine'],
    [null, ''],
  ])('shows the filter again once typed text is left unpicked', async (selected, shown) => {
    await render({ comuni: [UDINE], selected });
    await type('Trieste');

    await tabAway();

    expect(field.value).toBe(shown);
  });

  it.each([
    [{ loading: true }, 'Caricamento dei comuni…'],
    [{ failed: true }, 'Elenco dei comuni non disponibile'],
    [{}, 'Nessun comune trovato'],
  ])('says why a search finds nothing, given %o', async (state, message) => {
    await render({ comuni: [], ...state });

    await type('Udine');

    expect(offered()).toEqual([message]);
  });

  it('goes quietly with the page while its list is open', async () => {
    await render({ comuni: [UDINE] });
    await type('Udi');
    const reported = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError');
    const logged = vi.spyOn(console, 'error');

    fixture.destroy();

    expect(reported).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
    expect(offered()).toEqual([]);
  });

  it('keeps the focus on the field when the keyboard clears it', async () => {
    await render({ comuni: [UDINE], selected: UDINE });
    const clear: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    clear.focus();

    // A click with no click count, which is what Enter and Space make.
    clear.click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(field);
    expect(offered()).toEqual([]);
  });
});
