import { HttpClient } from '@angular/common/http';
import {
  DestroyRef,
  ErrorHandler,
  inject,
  Injectable,
  signal,
  WritableSignal,
} from '@angular/core';
import { Observable, Subscription, throwError } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { PointOfInterest } from '../../../models/poi.model';

// The id comes from the address bar, decoded, and becomes part of the request path: a `/`, a `?` or
// a dot segment there would ask another endpoint.
const PLACE_ID = /^[\w-]+$/;

/**
 * The place a page shows and the places like it, each loaded on its own so that one can fail
 * without the other. Provided by the page, with which its requests end.
 */
@Injectable()
export class PoiDetailService {
  private readonly http = inject(HttpClient);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly endpoint = `${environment.apiUrl}poi`;

  private readonly placeState = signal<PointOfInterest | null>(null);
  private readonly placeFailedState = signal(false);
  private readonly similarState = signal<PointOfInterest[]>([]);
  private readonly similarFailedState = signal(false);
  private placeRequest?: Subscription;
  private similarRequest?: Subscription;

  /** Null until the place has arrived. */
  readonly place = this.placeState.asReadonly();
  /** Whether the latest request for the place failed. */
  readonly placeFailed = this.placeFailedState.asReadonly();
  /** The places like it; empty until they have arrived. */
  readonly similar = this.similarState.asReadonly();
  /** Whether the latest request for the places like it failed. */
  readonly similarFailed = this.similarFailedState.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.placeRequest?.unsubscribe();
      this.similarRequest?.unsubscribe();
    });
  }

  /**
   * Asks for a place, giving up an earlier request still unanswered. A failure sets `placeFailed`
   * and is reported to the `ErrorHandler`. An id that is not letters, digits, `_` and `-` is not
   * sent, and counts as a failure.
   *
   * @param poiId - the place to ask for
   */
  loadPlace(poiId: string): void {
    this.placeRequest?.unsubscribe();
    this.placeRequest = this.load(
      this.getForPlace<PointOfInterest>(poiId),
      (place) => this.placeState.set(place),
      this.placeFailedState,
    );
  }

  /**
   * Asks for the places like a place, giving up an earlier request still unanswered. A failure sets
   * `similarFailed` and is reported to the `ErrorHandler`. An id that is not letters, digits, `_`
   * and `-` is not sent, and counts as a failure.
   *
   * @param poiId - the place they are like
   */
  loadSimilar(poiId: string): void {
    this.similarRequest?.unsubscribe();
    this.similarRequest = this.load(
      this.getForPlace<PointOfInterest[]>(poiId, '/related'),
      (similar) => this.similarState.set(similar),
      this.similarFailedState,
    );
  }

  private getForPlace<Answer>(poiId: string, subPath = ''): Observable<Answer> {
    if (!PLACE_ID.test(poiId)) return throwError(() => new Error('Not a well-formed place id'));
    return this.http.get<Answer>(`${this.endpoint}/${poiId}${subPath}`);
  }

  private load<Answer>(
    request: Observable<Answer>,
    keep: (answer: Answer) => void,
    failed: WritableSignal<boolean>,
  ): Subscription {
    failed.set(false);
    return request.subscribe({
      next: keep,
      error: (error: unknown) => {
        failed.set(true);
        this.errorHandler.handleError(error);
      },
    });
  }
}
