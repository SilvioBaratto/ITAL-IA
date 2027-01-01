import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationError, Router, RouterOutlet } from '@angular/router';
import { filter, map, take } from 'rxjs';

import { ThemeService } from './services/theme.service';
import { PageSpinnerComponent } from './shared/utils/page-spinner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, PageSpinnerComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** The root: the page of the current address, or a spinner until the first one is there. */
export class App {
  // A redirect cancels its navigation and starts another, so only an end or a failure counts.
  protected readonly isOpeningFirstPage = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd || event instanceof NavigationError),
      take(1),
      map(() => false),
    ),
    { initialValue: true },
  );

  constructor() {
    // Created for its effect: screens with no theme control still have to follow the OS theme.
    inject(ThemeService);
  }
}
