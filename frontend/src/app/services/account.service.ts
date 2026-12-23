import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

/** The signed-in user's account on the API. */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${environment.apiUrl}auth/account`;

  /**
   * Deletes the signed-in user's account and everything stored for it. The session is left as it
   * is, so ending it is up to the caller.
   *
   * @returns completes once the account is gone, and errors with the `HttpErrorResponse` of a
   *   refusal; nothing is sent until it is subscribed to
   */
  deleteAccount(): Observable<void> {
    return this.http.delete<void>(this.endpoint);
  }
}
