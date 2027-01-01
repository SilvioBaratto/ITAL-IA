import { ErrorHandler, Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { catchError, map, Observable, of, Subscription, tap } from 'rxjs';
import { ExploreCategory, ExploreData } from '../models/explore.model';
import { RegionService } from './region.service';

/** The file of prompts that serves a region which has none of its own. */
const DEFAULT_PROMPTS_ID = '_default';

// The app's hosts answer a file they do not have with its HTML page and status 200, which then
// fails to parse as JSON.
function isMissingFile(failure: unknown): boolean {
  if (!(failure instanceof HttpErrorResponse)) return false;
  if (failure.status === HttpStatusCode.NotFound) return true;
  const unparsedBody: unknown = failure.error?.text;
  return (
    failure.status === HttpStatusCode.Ok &&
    typeof unparsedBody === 'string' &&
    unparsedBody.trimStart().startsWith('<')
  );
}

/** The questions the chat suggests about the selected region. */
@Injectable({
  providedIn: 'root',
})
export class ExploreService {
  private readonly http = inject(HttpClient);
  private readonly regionService = inject(RegionService);
  private readonly errorHandler = inject(ErrorHandler);

  private readonly cache = new Map<string, ExploreCategory[]>();
  private readonly categoriesSignal = signal<ExploreCategory[]>([]);
  private readonly loadingSignal = signal(false);
  private readonly errorSignal = signal(false);
  private pendingLoad?: Subscription;

  readonly prompts = this.categoriesSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();

  constructor() {
    effect(() => {
      const region = this.regionService.selectedRegion();
      this.loadPrompts(region.id);
    });
  }

  /** Loads the prompts of the selected region again, without using what was kept of them. */
  retry(): void {
    const regionId = this.regionService.selectedRegion().id;
    this.cache.delete(regionId);
    this.loadPrompts(regionId);
  }

  private loadPrompts(regionId: string): void {
    // A late reply would show the prompts of a region that has been left.
    this.pendingLoad?.unsubscribe();
    this.loadingSignal.set(true);
    this.errorSignal.set(false);

    this.pendingLoad = this.categoriesOf(regionId)
      .pipe(catchError((error: unknown) => this.defaultCategories(error)))
      .subscribe({
        next: (categories) => {
          this.categoriesSignal.set(categories);
          this.loadingSignal.set(false);
        },
        error: (error: unknown) => {
          this.errorHandler.handleError(error);
          this.categoriesSignal.set([]);
          this.errorSignal.set(true);
          this.loadingSignal.set(false);
        },
      });
  }

  // Most regions have no file of their own, so only another kind of failure is worth reporting.
  private defaultCategories(failure: unknown): Observable<ExploreCategory[]> {
    if (!isMissingFile(failure)) this.errorHandler.handleError(failure);
    return this.categoriesOf(DEFAULT_PROMPTS_ID);
  }

  private categoriesOf(fileId: string): Observable<ExploreCategory[]> {
    const cached = this.cache.get(fileId);
    if (cached) return of(cached);
    return this.http.get<ExploreData>(`assets/explore/${fileId}.json`).pipe(
      map(({ categories }) => categories),
      tap((categories) => this.cache.set(fileId, categories)),
    );
  }
}
