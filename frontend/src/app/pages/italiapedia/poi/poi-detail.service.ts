import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, ErrorHandler, inject, Injectable, signal } from '@angular/core';
import { Observable, Subscription, throwError } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { PointOfInterest } from '../../../models/poi.model';

// The id comes from the address bar, decoded, and becomes part of the request path: a `/`, a `?` or
// a dot segment there would ask another endpoint.
const PLACE_ID = /^[\w-]+$/;

// What the API answers for an id that it cannot read, or has no place for.
const NO_SUCH_PLACE_STATUSES: readonly number[] = [400, 404];

// No dot, or the host and port of `www.example.it:8080` would pass for a scheme.
const URL_SCHEME = /^[a-z][a-z\d+-]*:/i;

class MalformedPlaceId extends Error {
  constructor() {
    super('Not a well-formed place id');
  }
}

const isNoSuchPlace = (error: unknown) =>
  error instanceof MalformedPlaceId ||
  (error instanceof HttpErrorResponse && NO_SUCH_PLACE_STATUSES.includes(error.status));

// The ingested addresses are not checked, and a link to `www.example.it` would stay inside the app.
function withAbsoluteWebsite(place: PointOfInterest): PointOfInterest {
  const { websiteUrl } = place;
  if (!websiteUrl || URL_SCHEME.test(websiteUrl)) return place;
  return { ...place, websiteUrl: `https://${websiteUrl.replace(/^\/+/, '')}` };
}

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
  private readonly placeMissingState = signal(false);
  private readonly similarState = signal<PointOfInterest[]>([]);
  private readonly similarFailedState = signal(false);
  private placeRequest?: Subscription;
  private similarRequest?: Subscription;

  /** Null until the place has arrived. */
  readonly place = this.placeState.asReadonly();
  /** Whether the latest request for the place failed in a way that asking again may mend. */
  readonly placeFailed = this.placeFailedState.asReadonly();
  /** Whether the latest request found that there is no such place. */
  readonly placeMissing = this.placeMissingState.asReadonly();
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
   * Asks for a place, giving up an earlier request still unanswered. A website without a scheme
   * gets `https://`. A failure sets `placeMissing` when the API has no such place (400 or 404) and
   * `placeFailed` otherwise, and is reported to the `ErrorHandler`. An id that is not letters,
   * digits, `_` and `-` is not sent, and sets `placeMissing`.
   *
   * @param poiId - the place to ask for
   */
  loadPlace(poiId: string): void {
    this.placeRequest?.unsubscribe();
    this.placeFailedState.set(false);
    this.placeMissingState.set(false);
    this.placeRequest = this.load(
      this.getForPlace<PointOfInterest>(poiId),
      (place) => this.placeState.set(withAbsoluteWebsite(place)),
      (error) => (isNoSuchPlace(error) ? this.placeMissingState : this.placeFailedState).set(true),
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
    this.similarFailedState.set(false);
    this.similarRequest = this.load(
      this.getForPlace<PointOfInterest[]>(poiId, '/related'),
      (similar) => this.similarState.set(similar),
      () => this.similarFailedState.set(true),
    );
  }

  private getForPlace<Answer>(poiId: string, subPath = ''): Observable<Answer> {
    if (!PLACE_ID.test(poiId)) return throwError(() => new MalformedPlaceId());
    return this.http.get<Answer>(`${this.endpoint}/${poiId}${subPath}`);
  }

  private load<Answer>(
    request: Observable<Answer>,
    keep: (answer: Answer) => void,
    fail: (error: unknown) => void,
  ): Subscription {
    return request.subscribe({
      next: keep,
      error: (error: unknown) => {
        fail(error);
        this.errorHandler.handleError(error);
      },
    });
  }
}
