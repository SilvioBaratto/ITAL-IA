import { HttpInterceptorFn } from '@angular/common/http';
import { ErrorHandler, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { from, switchMap, catchError, throwError } from 'rxjs';

const PUBLIC_GET_PREFIXES = ['regions', 'poi', 'comuni'];

function isPublicGet(req: { method: string; url: string }): boolean {
  if (req.method !== 'GET') return false;
  const path = req.url.split('?')[0];
  return PUBLIC_GET_PREFIXES.some((prefix) => new RegExp(`/api/v1/${prefix}(/|$)`).test(path));
}

let refreshPromise: Promise<string | null> | null = null;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const errorHandler = inject(ErrorHandler);

  const token = authService.getAccessToken();
  const authedReq =
    token && !isPublicGet(req)
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authedReq).pipe(
    catchError((error) => {
      if (error.status === 401) {
        return from(handleTokenRefresh(authService)).pipe(
          // A refresh that could not be tried says nothing about the session, so it is kept.
          catchError((refreshError) => {
            errorHandler.handleError(refreshError);
            return throwError(() => error);
          }),
          switchMap((newToken) => {
            if (newToken) {
              const retryReq = req.clone({ setHeaders: { Authorization: `Bearer ${newToken}` } });
              return next(retryReq);
            }
            return from(authService.logout()).pipe(
              switchMap(() => {
                router.navigate(['/login'], { replaceUrl: true });
                return throwError(() => error);
              }),
            );
          }),
        );
      }
      return throwError(() => error);
    }),
  );
};

function handleTokenRefresh(authService: AuthService): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = authService.refreshSession().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}
