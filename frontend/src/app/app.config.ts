import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  provideRouter,
  RouteReuseStrategy,
  withComponentInputBinding,
  withNavigationErrorHandler,
} from '@angular/router';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { provideLucideConfig } from '@lucide/angular';

import { routes } from './app.routes';
import { authInterceptor } from './interceptors/auth.interceptor';
import { recoverFromChunkLoadFailure } from './shared/navigation/chunk-load-recovery';
import { RebuildOnParamChangeStrategy } from './shared/utils/rebuild-on-param-change';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withNavigationErrorHandler(recoverFromChunkLoadFailure),
    ),
    { provide: RouteReuseStrategy, useClass: RebuildOnParamChangeStrategy },
    provideHttpClient(withXhr(), withInterceptors([authInterceptor])),
    provideLucideConfig({ strokeWidth: 1.5 }),
  ],
};
