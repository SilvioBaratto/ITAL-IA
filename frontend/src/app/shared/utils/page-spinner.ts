import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatProgressSpinner } from '@angular/material/progress-spinner';

const PAGE_SPINNER_DIAMETER = 40;

/** Stands for a screen that is still being prepared, centred in the room its parent gives it. */
@Component({
  selector: 'app-page-spinner',
  imports: [MatProgressSpinner],
  template: `<mat-progress-spinner
    mode="indeterminate"
    aria-label="Caricamento in corso"
    [diameter]="diameter"
  />`,
  styles: `
    :host {
      display: grid;
      place-items: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageSpinnerComponent {
  protected readonly diameter = PAGE_SPINNER_DIAMETER;
}
