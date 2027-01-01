import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { ThemeService } from '../../services/theme.service';
import { ToastService } from '../../services/toast.service';
import { icons } from '../icons';
import { WindowSizeClass, WindowSizeClassService } from '../layout/window-size-class.service';
import { RegionPickerService } from '../region-picker/region-picker.service';
import { NavigationControlsService } from './navigation-controls.service';

interface Doubles {
  authService?: object;
  themeService?: object;
  geolocation?: object;
  toastService?: object;
  errorHandler?: object;
  sizeClass?: WindowSizeClass;
}

function controlsWith({
  authService = {},
  themeService = {},
  geolocation = {},
  toastService = {},
  errorHandler = { handleError: vi.fn() },
  sizeClass = 'expanded',
}: Doubles): NavigationControlsService {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: AuthService, useValue: authService },
      { provide: GeolocationService, useValue: geolocation },
      { provide: RegionService, useValue: {} },
      { provide: ThemeService, useValue: themeService },
      { provide: RegionPickerService, useValue: {} },
      { provide: ToastService, useValue: toastService },
      { provide: ErrorHandler, useValue: errorHandler },
      { provide: WindowSizeClassService, useValue: { current: signal(sizeClass) } },
    ],
  });
  return TestBed.inject(NavigationControlsService);
}

function geolocationDouble({ loading = false, isRefusing = false } = {}) {
  const isDenied = signal(false);
  return {
    isAvailable: signal(true),
    isDenied,
    hasPosition: signal(false),
    loading: signal(loading),
    displayLocation: signal<string | null>(null),
    getCurrentPosition: vi.fn(() => {
      if (!isRefusing) return Promise.resolve({});
      isDenied.set(true);
      return Promise.reject(new Error('User denied Geolocation'));
    }),
  };
}

const toastDouble = () => ({ confirm: vi.fn(), showFailure: vi.fn() });

describe('NavigationControlsService', () => {
  it('leaves for the login page even when ending the session fails', async () => {
    const failure = new Error('offline');
    const controls = controlsWith({ authService: { logout: () => Promise.reject(failure) } });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await expect(controls.signOut()).rejects.toBe(failure);

    expect(navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  it('gives the theme control the icon of the look on screen', () => {
    const isDark = signal(false);
    const controls = controlsWith({ themeService: { isDark } });

    expect(controls.themeIcon()).toBe(icons.sun);
    isDark.set(true);

    expect(controls.themeIcon()).toBe(icons.moon);
  });

  it('names the location button after what pressing it does once the position is shown', () => {
    const geolocation = geolocationDouble();
    const controls = controlsWith({ geolocation });
    expect(controls.location()!.accessibleName).toBe('Usa la mia posizione');

    geolocation.hasPosition.set(true);
    geolocation.displayLocation.set('Udine');

    expect(controls.location()!.accessibleName).toBe('Udine, aggiorna la posizione');
  });

  it('says that the position was refused, and reports the refusal', async () => {
    const toastService = toastDouble();
    const errorHandler = { handleError: vi.fn() };
    const geolocation = geolocationDouble({ isRefusing: true });
    const controls = controlsWith({ geolocation, toastService, errorHandler });

    await controls.locate();

    expect(toastService.showFailure).toHaveBeenCalledWith(
      'Posizione non consentita: attivala dal browser',
    );
    expect(errorHandler.handleError).toHaveBeenCalledTimes(1);
  });

  it('says that the position cannot be had when the browser gives up', async () => {
    const toastService = toastDouble();
    const geolocation = geolocationDouble();
    geolocation.getCurrentPosition.mockRejectedValue(new Error('Timeout expired'));
    const controls = controlsWith({ geolocation, toastService, sizeClass: 'compact' });

    await controls.locate();

    expect(toastService.showFailure).toHaveBeenCalledWith('Posizione non disponibile: riprova');
    expect(toastService.confirm).not.toHaveBeenCalled();
  });

  it('confirms a new position on a phone, where nothing on screen shows it', async () => {
    const toastService = toastDouble();
    const geolocation = geolocationDouble();
    const controls = controlsWith({ geolocation, toastService, sizeClass: 'compact' });

    await controls.locate();

    expect(toastService.confirm).toHaveBeenCalledWith('Posizione aggiornata');
  });

  it('leaves the confirmation to the location button where that stays on screen', async () => {
    const toastService = toastDouble();
    const controls = controlsWith({ geolocation: geolocationDouble(), toastService });

    await controls.locate();

    expect(toastService.confirm).not.toHaveBeenCalled();
  });

  it('asks for the position once at a time', async () => {
    const geolocation = geolocationDouble({ loading: true });
    const controls = controlsWith({ geolocation, toastService: toastDouble() });

    await controls.locate();

    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });
});
