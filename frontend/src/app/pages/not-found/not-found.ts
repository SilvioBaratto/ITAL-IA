import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { icons } from '../../shared/icons';

/** Shown for an address that matches no route, with the way back home. */
@Component({
  selector: 'app-not-found',
  imports: [MatButton, RouterLink, LucideDynamicIcon],
  template: `
    <main class="not-found animate-fade-in-up" lang="it">
      <p class="not-found-code" aria-hidden="true">404</p>
      <h1>Pagina non trovata</h1>
      <p class="not-found-text">La pagina che stai cercando non esiste o è stata spostata</p>
      <a matButton="filled" routerLink="/">
        <svg matButtonIcon [lucideIcon]="icons.house" strokeWidth="2" aria-hidden="true"></svg>
        Torna alla home
      </a>
    </main>
  `,
  styleUrl: './not-found.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent {
  protected readonly icons = icons;
}
