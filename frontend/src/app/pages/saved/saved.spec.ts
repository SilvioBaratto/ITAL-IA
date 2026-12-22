import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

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
  let fixture: ComponentFixture<SavedPageComponent>;

  beforeEach(async () => {
    unsave.mockReset().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: WindowSizeClassService, useValue: { current: signal('expanded') } },
        { provide: ToastService, useValue: { show: vi.fn() } },
        {
          provide: SavedItemsService,
          useValue: {
            loading: signal(false),
            loadingMore: signal(false),
            error: signal(false),
            hasMore: signal(false),
            hasSavedItems: signal(true),
            total: signal(1),
            savedItems: signal([OSTERIA]),
            unsave,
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
});
