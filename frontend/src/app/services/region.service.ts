import { ErrorHandler, Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, EMPTY } from 'rxjs';
import { environment } from '../../environments/environment';
import { Region } from '../models/region.model';

const STORAGE_KEY = 'italia-region';
const DEFAULT_REGION = 'friuli-venezia-giulia';

const ALL_REGIONS: Region[] = [
  // Nord
  { id: 'piemonte', name: 'Piemonte', group: 'nord', hasKB: false },
  { id: 'valle-d-aosta', name: "Valle d'Aosta", group: 'nord', hasKB: false },
  { id: 'lombardia', name: 'Lombardia', group: 'nord', hasKB: false },
  { id: 'trentino-alto-adige', name: 'Trentino-Alto Adige', group: 'nord', hasKB: false },
  { id: 'veneto', name: 'Veneto', group: 'nord', hasKB: false },
  { id: 'friuli-venezia-giulia', name: 'Friuli Venezia Giulia', group: 'nord', hasKB: true },
  { id: 'liguria', name: 'Liguria', group: 'nord', hasKB: false },
  { id: 'emilia-romagna', name: 'Emilia-Romagna', group: 'nord', hasKB: false },
  // Centro
  { id: 'toscana', name: 'Toscana', group: 'centro', hasKB: false },
  { id: 'umbria', name: 'Umbria', group: 'centro', hasKB: false },
  { id: 'marche', name: 'Marche', group: 'centro', hasKB: false },
  { id: 'lazio', name: 'Lazio', group: 'centro', hasKB: false },
  { id: 'abruzzo', name: 'Abruzzo', group: 'centro', hasKB: false },
  { id: 'molise', name: 'Molise', group: 'centro', hasKB: false },
  // Sud
  { id: 'campania', name: 'Campania', group: 'sud', hasKB: false },
  { id: 'puglia', name: 'Puglia', group: 'sud', hasKB: false },
  { id: 'basilicata', name: 'Basilicata', group: 'sud', hasKB: false },
  { id: 'calabria', name: 'Calabria', group: 'sud', hasKB: false },
  // Isole
  { id: 'sicilia', name: 'Sicilia', group: 'isole', hasKB: false },
  { id: 'sardegna', name: 'Sardegna', group: 'isole', hasKB: false },
];

interface ApiRegion {
  id: string;
  name: string;
  group: 'NORD' | 'CENTRO' | 'SUD' | 'ISOLE';
  hasKB: boolean;
}

const isSameRegion = (one: Region, other: Region) =>
  one.id === other.id && one.name === other.name && one.hasKB === other.hasKB;

function readStoredRegionId(errorHandler: ErrorHandler): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    // Storage blocked by the browser: the app starts on the default region.
    errorHandler.handleError(error);
    return null;
  }
}

@Injectable({
  providedIn: 'root',
})
export class RegionService {
  private readonly http = inject(HttpClient);
  // Declared before `selectedRegion`, whose initial value reports through it.
  private readonly errorHandler = inject(ErrorHandler);
  private readonly endpoint = `${environment.apiUrl}regions`;

  readonly regions = signal<Region[]>(ALL_REGIONS);

  // The saved places reload on every change of this signal, so the same region read again from the
  // API must not count as one.
  readonly selectedRegion = signal<Region>(this.loadPersistedRegion(), { equal: isSameRegion });

  readonly selectedRegionHasKB = computed(() => this.selectedRegion().hasKB);

  constructor() {
    this.http
      .get<ApiRegion[]>(this.endpoint)
      .pipe(catchError(() => EMPTY))
      .subscribe((apiRegions) => {
        const mapped: Region[] = apiRegions.map((r) => ({
          id: r.id,
          name: r.name,
          group: r.group.toLowerCase() as Region['group'],
          hasKB: r.hasKB,
        }));
        this.regions.set(mapped);

        // Re-resolve selected region so hasKB reflects DB truth
        const currentId = this.selectedRegion().id;
        const fresh = mapped.find((r) => r.id === currentId);
        if (fresh) {
          this.selectedRegion.set(fresh);
        }
      });
  }

  /** The display name of a region, or the id itself for a region the list does not know. */
  nameOf(id: string): string {
    return this.regions().find((region) => region.id === id)?.name ?? id;
  }

  selectRegion(id: string): void {
    const region = this.regions().find((r) => r.id === id);
    if (!region) return;
    this.selectedRegion.set(region);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch (error) {
      // Storage blocked or full: the choice holds for this visit only.
      this.errorHandler.handleError(error);
    }
  }

  private loadPersistedRegion(): Region {
    const storedId = readStoredRegionId(this.errorHandler) ?? DEFAULT_REGION;
    return (
      this.regions().find((r) => r.id === storedId) ??
      this.regions().find((r) => r.id === DEFAULT_REGION)!
    );
  }
}
