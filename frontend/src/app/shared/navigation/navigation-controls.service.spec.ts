import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { ThemeService } from '../../services/theme.service';
import { icons } from '../icons';
import { RegionPickerService } from '../region-picker/region-picker.service';
import { NavigationControlsService } from './navigation-controls.service';

function controlsWith({ authService = {}, themeService = {} }): NavigationControlsService {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: AuthService, useValue: authService },
      { provide: GeolocationService, useValue: {} },
      { provide: RegionService, useValue: {} },
      { provide: ThemeService, useValue: themeService },
      { provide: RegionPickerService, useValue: {} },
    ],
  });
  return TestBed.inject(NavigationControlsService);
}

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
});
