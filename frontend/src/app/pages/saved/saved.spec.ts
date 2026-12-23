import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SavedItem } from '../../models/saved-item.model';
import { SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { WindowSizeClassService } from '../../shared/layout/window-size-class.service';
import { SavedPageComponent } from './saved';

const OSTERIA: SavedItem = {
  id: 'saved-1',
  userId: 'u1',
  name: 'Antica Osteria',
  category: 'RESTAURANT',
  region: 'friuli-venezia-giulia',
  description: 'Cucina friulana',
  address: null,
  mapsUrl: null,
  website: null,
  imageUrl: null,
  savedAt: '',
};
const ESCAPE_KEY_CODE = 27;

const openedDetail = () => document.querySelector('app-saved-detail');

describe('SavedPageComponent', () => {
  const unsave = vi.fn();
  const restore = vi.fn();
  const loadMore = vi.fn();
  const show = vi.fn();
  const showFailure = vi.fn();
  const handleError = vi.fn();
  let fixture: ComponentFixture<SavedPageComponent>;

  beforeEach(async () => {
    for (const mock of [restore, loadMore, show, showFailure, handleError]) mock.mockReset();
    unsave.mockReset().mockReturnValue(of(undefined));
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
        {
          provide: SavedItemsService,
          useValue: {
            loading: signal(false),
            loadingMore: signal(false),
            error: signal(false),
            hasMore: signal(true),
            hasSavedItems: signal(true),
            total: signal(1),
            savedItems: signal([OSTERIA]),
            unsave,
            restore,
            loadMore,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SavedPageComponent);
    await fixture.whenStable();
  });

  async function openDetail(): Promise<void> {
    fixture.nativeElement.querySelector(`[aria-label="Vedi dettagli di ${OSTERIA.name}"]`).click();
    await vi.waitFor(() => expect(openedDetail()).not.toBeNull());
    await fixture.whenStable();
  }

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

  describe('when the server refuses', () => {
    const failure = new Error('refused');
    const refusal = () => throwError(() => failure);
    const press = (label: string) =>
      fixture.nativeElement.querySelector(`[aria-label="${label}"]`).click();
    const removeOsteria = () => press(`Rimuovi ${OSTERIA.name} dai salvati`);
    const offeredUndo = (): (() => void) => show.mock.calls[0][1];

    it('reports a removal and takes its notice over', () => {
      unsave.mockReturnValue(refusal());

      removeOsteria();

      expect(handleError).toHaveBeenCalledWith(failure);
      expect(showFailure).toHaveBeenCalledWith(
        `Impossibile rimuovere "${OSTERIA.name}" dai salvati`,
        offeredUndo(),
      );
      // In the other order the removal notice would replace the failure.
      expect(show.mock.invocationCallOrder[0]).toBeLessThan(
        showFailure.mock.invocationCallOrder[0],
      );
    });

    it('reports a failed "Annulla"', () => {
      restore.mockReturnValue(refusal());
      removeOsteria();

      offeredUndo()();

      expect(handleError).toHaveBeenCalledWith(failure);
      expect(showFailure).toHaveBeenCalledWith(
        `Impossibile ripristinare "${OSTERIA.name}"`,
        offeredUndo(),
      );
    });

    it('reports a next page that does not load', () => {
      loadMore.mockReturnValue(refusal());

      press('Carica altri elementi salvati');

      expect(handleError).toHaveBeenCalledWith(failure);
      expect(showFailure).toHaveBeenCalledWith('Impossibile caricare altri elementi', undefined);
    });
  });
});
