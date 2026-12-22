import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { ThemeService } from '../../services/theme.service';
import { RegionPickerService } from '../region-picker/region-picker.service';
import { NavigationControlsService } from './navigation-controls.service';

describe('NavigationControlsService', () => {
  it('leaves for the login page even when ending the session fails', async () => {
    const failure = new Error('offline');
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: AuthService, useValue: { logout: () => Promise.reject(failure) } },
        { provide: GeolocationService, useValue: {} },
        { provide: RegionService, useValue: {} },
        { provide: ThemeService, useValue: {} },
        { provide: RegionPickerService, useValue: {} },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await expect(TestBed.inject(NavigationControlsService).signOut()).rejects.toBe(failure);

    expect(navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });
});
