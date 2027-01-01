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

  describe('confirm()', () => {
    it('shows the message when nothing is on offer', () => {
      service.confirm('Posizione aggiornata');

      expect(open.mock.calls[0][1]?.data).toMatchObject({ message: 'Posizione aggiornata' });
    });

    it('leaves an "Annulla" on screen and only reads the message out', () => {
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce');
      service.show('A rimosso', vi.fn(), 'until-closed');

      service.confirm('Posizione aggiornata');

      expect(open).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith('Posizione aggiornata');
    });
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

    it('offers "Riprova" when it is given a retry', async () => {
      const retry = vi.fn();

      service.showFailure('Impossibile ripristinare A', undefined, retry);
      await clickButton('Riprova');

      expect(retry).toHaveBeenCalledOnce();
      await noNoticeLeft();
    });

    it('still offers the retry after another failure', async () => {
      const retry = vi.fn();
      service.showFailure('Impossibile ripristinare A', undefined, retry);
      await onlyNotice();

      service.showFailure('Impossibile salvare B');

      expect(await message()).toBe('Impossibile salvare B. Impossibile ripristinare A.');
      await clickButton('Riprova');
      expect(retry).toHaveBeenCalledOnce();
    });

    it('shows a newer "Annulla" again once the retry has been asked for', async () => {
      const retry = vi.fn();
      const undoB = vi.fn();
      service.show('B rimosso', undoB, 'until-closed');
      await onlyNotice();

      service.showFailure('Impossibile ripristinare A', undefined, retry);
      expect(await message()).toBe('Impossibile ripristinare A');
      await clickButton('Riprova');

      await vi.waitFor(async () => expect(await message()).toBe('B rimosso'));
      await clickButton('Annulla');
      expect(retry).toHaveBeenCalledOnce();
      expect(undoB).toHaveBeenCalledOnce();
    });
  });

  describe('focus', () => {
    let page: HTMLElement;

    beforeEach(() => {
      page = document.createElement('div');
      page.innerHTML = '<main id="main-content" tabindex="-1"><button>Prima</button></main>';
      document.body.append(page);
    });

    afterEach(() => page.remove());

    async function focusInNotice(name: string): Promise<HTMLButtonElement> {
      const button = findButton(await onlyNotice(), name)!;
      button.focus();
      return button;
    }

    it.each(['Annulla', 'Chiudi notifica'])(
      'goes back where it came from after "%s"',
      async (name) => {
        const origin = page.querySelector('button')!;
        origin.focus();
        service.show('Rimosso', vi.fn(), 'until-closed');

        (await focusInNotice(name)).click();

        expect(document.activeElement).toBe(origin);
      },
    );

    it('goes to the page content when where it came from has left', async () => {
      const origin = page.querySelector('button')!;
      origin.focus();
      service.show('Rimosso', vi.fn(), 'until-closed');
      const annulla = await focusInNotice('Annulla');
      origin.remove();

      annulla.click();

      expect(document.activeElement?.id).toBe('main-content');
    });

    it('is left alone when it was not in the notice', async () => {
      const origin = page.querySelector('button')!;
      service.show('Rimosso', vi.fn(), 'until-closed');
      const annulla = findButton(await onlyNotice(), 'Annulla')!;
      origin.focus();

      annulla.click();

      expect(document.activeElement).toBe(origin);
    });
  });
});
