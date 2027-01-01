import { InjectionToken } from '@angular/core';

/** Loads the app anew at its start page, dropping every root service and what it holds. */
export const LOAD_APP_AFRESH = new InjectionToken<() => void>('LoadAppAfresh', {
  providedIn: 'root',
  factory: () => () => window.location.replace('/'),
});
