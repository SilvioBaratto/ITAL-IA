import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { GeolocationService } from './geolocation.service';

const NEAREST_COMUNE = { name: 'Udine', province: 'UD', regionId: 'fvg', distance_km: 1 };
const PERMISSION_DENIED = 1;

describe('GeolocationService', () => {
  let permission: EventTarget & { state: PermissionState };
  let fix: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    permission = Object.assign(new EventTarget(), { state: 'granted' as PermissionState });
    fix = vi.fn((success: PositionCallback) =>
      success({
        coords: { latitude: 46.06, longitude: 13.23, accuracy: 10 },
        timestamp: 0,
      } as GeolocationPosition),
    );
    // jsdom has neither of the two.
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition: fix },
      permissions: { query: () => Promise.resolve(permission) },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
      ],
    });
  });

  // Stubs outlive their spec, and every spec file shares one global scope.
  afterEach(() => vi.unstubAllGlobals());

  const lookUp = () => TestBed.inject(HttpTestingController).expectOne(() => true);

  function changePermission(state: PermissionState): void {
    permission.state = state;
    permission.dispatchEvent(new Event('change'));
  }

  async function locatedService(): Promise<GeolocationService> {
    const service = TestBed.inject(GeolocationService);
    await service.getCurrentPosition();
    return service;
  }

  it('forgets the position when the permission is withdrawn', async () => {
    const service = await locatedService();
    lookUp().flush(NEAREST_COMUNE);
    expect(service.displayLocation()).toBe('Udine');

    changePermission('denied');

    expect(service.position()).toBeNull();
    expect(service.comuneName()).toBeNull();
  });

  it('keeps no name that arrives after the permission was withdrawn', async () => {
    const service = await locatedService();

    changePermission('denied');
    lookUp().flush(NEAREST_COMUNE);

    expect(service.displayLocation()).toBeNull();
  });

  const reportedErrors = () =>
    vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();

  it('reports that the comune could not be named, without the coordinates', async () => {
    const report = reportedErrors();
    await locatedService();

    lookUp().flush('', { status: 500, statusText: 'Server Error' });

    expect(report.mock.calls).toEqual([
      [new Error('Nearest comune lookup failed with status 500')],
    ]);
  });

  it('reports a permission query that fails', async () => {
    const failure = new TypeError('geolocation is not a permission name here');
    vi.stubGlobal('navigator', { permissions: { query: () => Promise.reject(failure) } });
    const report = reportedErrors();

    TestBed.inject(GeolocationService);

    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(failure));
  });

  it('forgets the position when a later request is refused', async () => {
    const service = await locatedService();
    lookUp().flush(NEAREST_COMUNE);
    fix.mockImplementation((_success: PositionCallback, fail: PositionErrorCallback) =>
      fail({ code: PERMISSION_DENIED } as GeolocationPositionError),
    );

    await expect(service.getCurrentPosition()).rejects.toBeDefined();

    expect(service.position()).toBeNull();
    expect(service.displayLocation()).toBeNull();
  });
});
