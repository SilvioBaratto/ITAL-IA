import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SavedItem } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { WindowSizeClassService } from '../../shared/layout/window-size-class.service';
import { SavedPageComponent } from './saved';

const FRIULI = { id: 'friuli-venezia-giulia', name: 'Friuli Venezia Giulia' };
const TOSCANA = { id: 'toscana', name: 'Toscana' };
const OSTERIA: SavedItem = {
  id: 'saved-1',
  userId: 'u1',
  name: 'Antica Osteria',
  category: 'RESTAURANT',
  region: FRIULI.id,
  description: 'Cucina friulana',
  address: null,
  mapsUrl: null,
  website: null,
  imageUrl: null,
  savedAt: '',
};
const MUSEUM: SavedItem = { ...OSTERIA, id: 'saved-2', name: 'Museo', category: 'MUSEUM' };
const UFFIZI: SavedItem = { ...MUSEUM, id: 'saved-3', name: 'Uffizi', region: TOSCANA.id };
const ESCAPE_KEY_CODE = 27;

const openedDetail = () => document.querySelector('app-saved-detail');

describe('SavedPageComponent', () => {
  const unsave = vi.fn();
  const restore = vi.fn();
  const show = vi.fn();
  const showFailure = vi.fn();
  const handleError = vi.fn();
  let places: ReturnType<typeof signal<SavedItem[]>>;
  let region: ReturnType<typeof signal<{ id: string; name: string }>>;
  let fixture: ComponentFixture<SavedPageComponent>;

  beforeEach(async () => {
    for (const mock of [show, showFailure, handleError]) mock.mockReset();
    unsave.mockReset().mockReturnValue(of(undefined));
    restore.mockReset().mockReturnValue(of(undefined));
    places = signal([OSTERIA]);
    region = signal(FRIULI);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: WindowSizeClassService, useValue: { current: signal('expanded') } },
        { provide: ToastService, useValue: { show, showFailure } },
        { provide: ErrorHandler, useValue: { handleError } },
        { provide: RegionService, useValue: { selectedRegion: region, nameOf: () => '' } },
        {
          provide: SavedItemsService,
          useValue: {
            loading: signal(false),
            error: signal(false),
            hasSavedItems: () => places().length > 0,
            total: () => places().length,
            savedItems: () => places(),
            unsave,
            restore,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SavedPageComponent);
    await fixture.whenStable();
  });

  const pageText = () => (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const press = (label: string) => find(`[aria-label="${label}"]`)!.click();
  const removeOsteria = () => press(`Rimuovi ${OSTERIA.name} dai salvati`);

  async function openDetail(): Promise<void> {
    press(`Vedi dettagli di ${OSTERIA.name}`);
    await vi.waitFor(() => expect(openedDetail()).not.toBeNull());
    await fixture.whenStable();
  }

  async function list(items: SavedItem[]): Promise<void> {
    places.set(items);
    await fixture.whenStable();
  }

  it('lists only the places of the selected region', async () => {
    await list([OSTERIA, UFFIZI]);

    expect(pageText()).toContain(OSTERIA.name);
    expect(pageText()).not.toContain(UFFIZI.name);
    expect(pageText()).toContain('1 luogo');
  });

  it.each([
    [[UFFIZI], "Hai 1 luogo salvato in un'altra regione. Cambia regione per vederlo."],
    [
      [UFFIZI, { ...UFFIZI, id: 'saved-4', name: 'Boboli' }],
      'Hai 2 luoghi salvati in altre regioni. Cambia regione per vederli.',
    ],
  ])('says where the saved places are when the region has none', async (elsewhere, hint) => {
    await list(elsewhere);

    expect(pageText()).toContain(`Nessun luogo salvato in ${FRIULI.name}`);
    expect(pageText()).toContain(hint);
  });

  it('invites to the chat when nothing at all is saved', async () => {
    await list([]);

    expect(pageText()).toContain('Non hai ancora salvato nulla');
  });

  it('follows the selected region', async () => {
    await list([OSTERIA, UFFIZI]);

    region.set(TOSCANA);
    await fixture.whenStable();

    expect(pageText()).toContain(UFFIZI.name);
    expect(pageText()).not.toContain(OSTERIA.name);
  });

  it('drops a category filter once its last place has gone', async () => {
    await list([OSTERIA, MUSEUM]);
    const chip = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('mat-chip-option'),
    ).find((option) => option.textContent?.trim() === 'Museo')!;
    chip.querySelector('button')!.click();
    await fixture.whenStable();
    expect(pageText()).not.toContain(OSTERIA.name);

    await list([OSTERIA]);

    expect(pageText()).toContain(OSTERIA.name);
  });

  it('leaves out a description that only repeats the name', async () => {
    await list([{ ...OSTERIA, description: OSTERIA.name }]);

    expect(find('.saved-card-description')).toBeNull();
  });

  it('ignores the second click of a double click', () => {
    find(`[aria-label="Rimuovi ${OSTERIA.name} dai salvati"]`)!.dispatchEvent(
      new MouseEvent('click', { detail: 2, bubbles: true }),
    );

    expect(unsave).not.toHaveBeenCalled();
  });

  it('gives the focus to the card that takes the place of a removed one', async () => {
    await list([OSTERIA, MUSEUM]);
    unsave.mockImplementation(() => {
      places.set([MUSEUM]);
      return of(undefined);
    });

    removeOsteria();
    await fixture.whenStable();

    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      `Vedi dettagli di ${MUSEUM.name}`,
    );
  });

  it('takes its open detail with it when the page is destroyed', async () => {
    await openDetail();

    fixture.destroy();

    await vi.waitFor(() => expect(openedDetail()).toBeNull());
    expect(unsave).not.toHaveBeenCalled();
  });

  it('still removes the place when Escape arrives while the detail is closing', async () => {
    await openDetail();
    const remove = openedDetail()!.querySelector<HTMLButtonElement>(
      `[aria-label="Rimuovi ${OSTERIA.name} dai salvati"]`,
    )!;

    remove.click();
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: ESCAPE_KEY_CODE, bubbles: true }),
    );

    await vi.waitFor(() => expect(openedDetail()).toBeNull());
    await vi.waitFor(() =>
      expect(unsave).toHaveBeenCalledWith(OSTERIA.name, OSTERIA.region, OSTERIA.category),
    );
    expect(unsave).toHaveBeenCalledTimes(1);
  });

  it('can still undo after the page is left', () => {
    removeOsteria();
    fixture.destroy();

    (show.mock.calls[0][1] as () => void)();

    expect(restore).toHaveBeenCalledWith(OSTERIA);
  });

  describe('when the server refuses', () => {
    const failure = new Error('refused');
    const refusal = () => throwError(() => failure);
    const offeredUndo = (): (() => void) => show.mock.calls[0][1];

    it('reports a removal and takes its notice over', () => {
      unsave.mockReturnValue(refusal());

      removeOsteria();

      expect(handleError).toHaveBeenCalledWith(failure);
      expect(showFailure).toHaveBeenCalledWith(
        `Impossibile rimuovere "${OSTERIA.name}" dai salvati`,
        offeredUndo(),
        undefined,
      );
      // In the other order the removal notice would replace the failure.
      expect(show.mock.invocationCallOrder[0]).toBeLessThan(
        showFailure.mock.invocationCallOrder[0],
      );
    });

    it('reports a failed "Annulla" and offers to try it again', () => {
      restore.mockReturnValue(refusal());
      removeOsteria();

      offeredUndo()();

      expect(handleError).toHaveBeenCalledWith(failure);
      expect(showFailure).toHaveBeenCalledWith(
        `Impossibile ripristinare "${OSTERIA.name}"`,
        offeredUndo(),
        offeredUndo(),
      );
    });
  });
});
