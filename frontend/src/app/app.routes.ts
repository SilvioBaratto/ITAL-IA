import { inject } from '@angular/core';
import { ResolveFn, Routes } from '@angular/router';
import { authGuard, guestGuard } from './guards/auth.guard';
import { RegionService } from './services/region.service';
import { REBUILD_ON_PARAM_CHANGE } from './shared/utils/rebuild-on-param-change';

// Resolved by the router, which writes the title anew after every navigation, filters included.
const regionTitle: ResolveFn<string> = (route) =>
  `${inject(RegionService).nameOf(route.paramMap.get('regionId') ?? '')} — Italiapedia`;

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./auth/login/login').then((m) => m.LoginComponent),
    canActivate: [guestGuard],
    title: 'Accesso',
  },
  {
    path: 'auth/forgot-password',
    loadComponent: () =>
      import('./auth/forgot-password/forgot-password').then((m) => m.ForgotPasswordComponent),
    canActivate: [guestGuard],
    title: 'Password dimenticata',
  },
  {
    path: 'auth/update-password',
    loadComponent: () =>
      import('./auth/update-password/update-password').then((m) => m.UpdatePasswordComponent),
    title: 'Nuova password',
  },
  {
    path: '',
    loadComponent: () => import('./shared/layout/layout').then((m) => m.LayoutComponent),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/chatbot/chatbot').then((m) => m.ChatbotComponent),
        title: 'Chat',
      },
      {
        path: 'saved',
        loadComponent: () => import('./pages/saved/saved').then((m) => m.SavedPageComponent),
        title: 'Salvati',
      },
      {
        path: 'italiapedia',
        loadComponent: () =>
          import('./pages/italiapedia/landing/italiapedia-landing').then(
            (m) => m.ItaliapediaLandingComponent,
          ),
        title: 'Italiapedia',
      },
      {
        path: 'italiapedia/:regionId',
        loadComponent: () =>
          import('./pages/italiapedia/region/italiapedia-region').then(
            (m) => m.ItaliapediaRegionComponent,
          ),
        title: regionTitle,
        // The page reads its region once, so another region needs a page of its own.
        data: { [REBUILD_ON_PARAM_CHANGE]: true },
      },
      {
        path: 'italiapedia/:regionId/:poiId',
        loadComponent: () =>
          import('./pages/italiapedia/poi/italiapedia-poi').then((m) => m.ItaliapediaPoiComponent),
        title: 'Italiapedia — Punto di interesse',
        // The page reads its place once, so a similar place needs a page of its own.
        data: { [REBUILD_ON_PARAM_CHANGE]: true },
      },
      {
        path: 'profile',
        loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfilePageComponent),
        title: 'Profilo',
      },
    ],
  },
  {
    path: '**',
    loadComponent: () => import('./pages/not-found/not-found').then((m) => m.NotFoundComponent),
    title: '404 — Pagina non trovata',
  },
];
