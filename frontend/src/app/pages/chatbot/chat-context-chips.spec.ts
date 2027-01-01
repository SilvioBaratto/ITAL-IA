import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { ThemeService } from '../../services/theme.service';
import { ToastService } from '../../services/toast.service';
import { RegionPickerService } from '../../shared/region-picker/region-picker.service';
import { ChatContextChipsComponent } from './chat-context-chips';

function geolocationDouble() {
  const hasPosition = signal(false);
  return {
    isAvailable: signal(true),
    isDenied: signal(false),
    hasPosition,
    loading: signal(false),
    displayLocation: signal('Udine'),
    getCurrentPosition: vi.fn(async () => hasPosition.set(true)),
  };
}

async function renderChips(geolocation: ReturnType<typeof geolocationDouble>) {
  const handleError = vi.fn();
  const showFailure = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: ErrorHandler, useValue: { handleError } },
      { provide: GeolocationService, useValue: geolocation },
      { provide: ToastService, useValue: { showFailure, confirm: vi.fn() } },
      { provide: AuthService, useValue: {} },
      { provide: RegionService, useValue: {} },
      { provide: ThemeService, useValue: {} },
      { provide: RegionPickerService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(ChatContextChipsComponent);
  fixture.componentRef.setInput('regionName', 'Friuli Venezia Giulia');
  fixture.componentRef.setInput('hasKb', true);
  await fixture.whenStable();
  const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
  return { fixture, button, handleError, showFailure };
}

describe('ChatContextChipsComponent', () => {
  it('reports a position that cannot be had, and says so', async () => {
    const refusal = new Error('User denied Geolocation');
    const geolocation = geolocationDouble();
    geolocation.getCurrentPosition.mockRejectedValue(refusal);
    const { button, handleError, showFailure } = await renderChips(geolocation);

    button.click();

    await vi.waitFor(() => expect(handleError).toHaveBeenCalledWith(refusal));
    expect(showFailure).toHaveBeenCalledWith('Posizione non disponibile: riprova');
  });

  it('moves the focus to the position that takes the place of the pressed button', async () => {
    const { button, fixture } = await renderChips(geolocationDouble());
    button.focus();

    button.click();
    await fixture.whenStable();

    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Udine'));
  });

  it('leaves the focus where it was taken while the position was on its way', async () => {
    const { button, fixture } = await renderChips(geolocationDouble());
    const elsewhere = document.body.appendChild(document.createElement('input'));

    button.click();
    elsewhere.focus();
    await fixture.whenStable();

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
});
