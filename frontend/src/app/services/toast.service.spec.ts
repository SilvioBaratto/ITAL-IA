import { LiveAnnouncer } from '@angular/cdk/a11y';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { MockInstance } from 'vitest';

import { ToastService } from './toast.service';

const notices = () => Array.from(document.querySelectorAll<HTMLElement>('.app-toast'));

// A replaced or closed bar stays in the page until its exit has finished.
async function onlyNotice(): Promise<HTMLElement> {
  await vi.waitFor(() => {
    expect(notices()).toHaveLength(1);
    expect(notices()[0].querySelector('button')).not.toBeNull();
  });
  return notices()[0];
}

async function noNoticeLeft(): Promise<void> {
  await vi.waitFor(() => expect(notices()).toHaveLength(0));
}

function findButton(notice: HTMLElement, name: string): HTMLButtonElement | undefined {
  return Array.from(notice.querySelectorAll('button')).find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name,
  );
}

async function clickButton(name: string): Promise<void> {
  findButton(await onlyNotice(), name)!.click();
}

describe('ToastService', () => {
  let service: ToastService;
  let open: MockInstance<MatSnackBar['openFromComponent']>;

  beforeEach(() => {
    open = vi.spyOn(MatSnackBar.prototype, 'openFromComponent');
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    service = TestBed.inject(ToastService);
  });

  // Spies outlive their spec, and every spec file shares one global scope.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('closes a timed notice after 5 s', () => {
    service.show('Salvato nei preferiti', vi.fn());

    expect(open.mock.calls[0][1]?.duration).toBe(5000);
  });

  it('keeps a removal notice until closed', () => {
    service.show('Rimosso', vi.fn(), 'until-closed');

    expect(open.mock.calls[0][1]?.duration).toBe(0);
  });

  it('marks the bar for its placement', () => {
    service.show('Salvato nei preferiti');

    expect(open.mock.calls[0][1]?.panelClass).toBe('app-toast');
  });

  it("announces the message once, from the bar's own live region", async () => {
    const announce = vi.spyOn(LiveAnnouncer.prototype, 'announce');

    service.show('Salvato nei preferiti');
    const notice = await onlyNotice();

    await vi.waitFor(() =>
      expect(notice.querySelector('[aria-live="polite"]')?.textContent).toContain(
        'Salvato nei preferiti',
      ),
    );
    expect(announce).not.toHaveBeenCalled();
  });

  it("runs only the visible notice's undo", async () => {
    const undoA = vi.fn();
    const undoB = vi.fn();

    service.show('A', undoA);
    service.show('B', undoB);
    await clickButton('Annulla');

    expect(undoB).toHaveBeenCalledOnce();
    expect(undoA).not.toHaveBeenCalled();
    await noNoticeLeft();
  });

  it('undoes once when "Annulla" is clicked again while the bar is leaving', async () => {
    const undo = vi.fn();
    service.show('Rimosso', undo, 'until-closed');
    const annulla = findButton(await onlyNotice(), 'Annulla')!;

    annulla.click();
    annulla.click();

    expect(undo).toHaveBeenCalledOnce();
  });

  it('closes from "Chiudi notifica" without undoing', async () => {
    const undo = vi.fn();
    service.show('Rimosso', undo, 'until-closed');

    await clickButton('Chiudi notifica');

    await noNoticeLeft();
    expect(undo).not.toHaveBeenCalled();
  });

  it('offers no "Annulla" when there is nothing to undo', async () => {
    service.show('Salvato nei preferiti');

    const notice = await onlyNotice();

    expect(notice.textContent).toContain('Salvato nei preferiti');
    expect(findButton(notice, 'Annulla')).toBeUndefined();
  });

  it('dismiss() closes the notice on screen without undoing', async () => {
    const undo = vi.fn();
    service.show('Rimosso', undo, 'until-closed');
    await onlyNotice();

    service.dismiss();

    await noNoticeLeft();
    expect(undo).not.toHaveBeenCalled();
  });

  describe('showFailure()', () => {
    // Material wraps the bar in a label of its own, buttons included.
    const message = async () =>
      (await onlyNotice())
        .querySelector('app-toast-snackbar .mat-mdc-snack-bar-label')
        ?.textContent?.trim();

    it('stays until closed', () => {
      service.showFailure('Impossibile salvare');

      expect(open.mock.calls[0][1]?.duration).toBe(0);
    });

    it('takes over the notice that the failure has made untrue', async () => {
      const undoA = vi.fn();
      service.show('A rimosso', undoA, 'until-closed');

      service.showFailure('Impossibile rimuovere A', undoA);

      expect(await message()).toBe('Impossibile rimuovere A');
      expect(findButton(await onlyNotice(), 'Annulla')).toBeUndefined();
    });

    it('keeps the "Annulla" of a newer notice', async () => {
      const undoA = vi.fn();
      const undoB = vi.fn();
      service.show('A rimosso', undoA, 'until-closed');
      service.show('B rimosso', undoB, 'until-closed');
      await onlyNotice();

      service.showFailure('Impossibile rimuovere A', undoA);

      expect(await message()).toBe('Impossibile rimuovere A. B rimosso.');
      await clickButton('Annulla');
      expect(undoB).toHaveBeenCalledOnce();
      expect(undoA).not.toHaveBeenCalled();
    });

    it('still offers it after a second failure, without piling up messages', async () => {
      const undo = vi.fn();
      service.show('B rimosso', undo, 'until-closed');
      await onlyNotice();

      service.showFailure('Primo errore');
      await onlyNotice();
      service.showFailure('Secondo errore');

      expect(await message()).toBe('Secondo errore. B rimosso.');
      await clickButton('Annulla');
      expect(undo).toHaveBeenCalledOnce();
    });

    it('does not bring back an "Annulla" the user has closed', async () => {
      service.show('A rimosso', vi.fn(), 'until-closed');
      await clickButton('Chiudi notifica');
      await noNoticeLeft();

      service.showFailure('Impossibile caricare');

      expect(await message()).toBe('Impossibile caricare');
      expect(findButton(await onlyNotice(), 'Annulla')).toBeUndefined();
    });
  });
});
