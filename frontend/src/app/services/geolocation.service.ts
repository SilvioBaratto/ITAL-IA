import { ErrorHandler, Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../environments/environment';

export interface GeoPosition {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export type GeoPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';

// The value of `GeolocationPositionError.PERMISSION_DENIED`, an interface jsdom does not define.
const PERMISSION_DENIED_CODE = 1;

interface NearestComuneResponse {
  name: string;
  province: string;
  regionId: string;
  distance_km: number;
}

@Injectable({ providedIn: 'root' })
export class GeolocationService {
  private readonly http = inject(HttpClient);
  private readonly errorHandler = inject(ErrorHandler);

  readonly position = signal<GeoPosition | null>(null);
  readonly loading = signal(false);
  readonly comuneName = signal<string | null>(null);
  readonly permissionState = signal<GeoPermissionState>(
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'prompt' : 'unavailable',
  );

  readonly hasPosition = computed(() => this.position() !== null);
  readonly isAvailable = computed(() => this.permissionState() !== 'unavailable');
  readonly isDenied = computed(() => this.permissionState() === 'denied');
  readonly displayLocation = computed(
    () => this.comuneName() ?? (this.hasPosition() ? 'Posizione attiva' : null),
  );

  constructor() {
    this.initPermissionListener();
  }

  getCurrentPosition(options?: PositionOptions): Promise<GeoPosition> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        this.permissionState.set('unavailable');
        reject(new Error('Geolocation not supported'));
        return;
      }

      this.loading.set(true);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const geoPos: GeoPosition = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            timestamp: pos.timestamp,
          };
          this.position.set(geoPos);
          this.applyPermission('granted');
          this.loading.set(false);
          this.resolveComune(geoPos.latitude, geoPos.longitude);
          resolve(geoPos);
        },
        (err) => {
          this.loading.set(false);
          if (err.code === PERMISSION_DENIED_CODE) this.applyPermission('denied');
          reject(err);
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000, ...options },
      );
    });
  }

  /**
   * Fetch the position once, but ONLY when permission is already granted —
   * this never shows a prompt. Safe to call from multiple pages (landing,
   * region): internal guards skip if a position is already loaded or a
   * request is in flight, so duplicate calls are cheap no-ops.
   */
  async locateIfGranted(): Promise<void> {
    if (this.permissionState() !== 'granted') return;
    if (this.hasPosition() || this.loading()) return;
    try {
      await this.getCurrentPosition();
    } catch {
      // denied/timeout — state is tracked on the service, nothing to do here
    }
  }

  private resolveComune(lat: number, lng: number): void {
    this.http
      .get<NearestComuneResponse>(`${environment.apiUrl}comuni/nearest`, {
        params: { latitude: lat.toString(), longitude: lng.toString() },
      })
      .subscribe({
        // The permission may have been withdrawn while the name was being looked up.
        next: (result) => this.comuneName.set(this.hasPosition() ? result.name : null),
        error: ({ status }: HttpErrorResponse) => {
          // The response itself names the address asked for, and with it the user's coordinates.
          const failure = new Error(`Nearest comune lookup failed with status ${status}`);
          this.errorHandler.handleError(failure);
          this.comuneName.set(null);
        },
      });
  }

  // A withdrawn permission takes the position with it: questions must stop carrying it.
  private applyPermission(state: GeoPermissionState): void {
    this.permissionState.set(state);
    if (state !== 'denied') return;
    this.position.set(null);
    this.comuneName.set(null);
  }

  private async initPermissionListener(): Promise<void> {
    if (typeof navigator === 'undefined' || !('permissions' in navigator)) return;

    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      this.applyPermission(status.state as GeoPermissionState);
      status.addEventListener('change', () => {
        this.applyPermission(status.state as GeoPermissionState);
      });
    } catch (error) {
      // Some browsers cannot be asked about this permission; asking for a position still works.
      this.errorHandler.handleError(error);
    }
  }
}
