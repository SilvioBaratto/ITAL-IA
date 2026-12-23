import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { PointOfInterest } from '../../../models/poi.model';
import { PoiCardComponent } from '../../../shared/poi-card/poi-card';
import { HorizontalScrollDirective } from '../../../shared/utils/horizontal-scroll.directive';
import { LoadErrorComponent } from '../region/load-error';

// A single place does not make a section of its own.
const FEWEST_SHOWN = 2;

/** The places like the one a page shows, in a row that scrolls sideways. */
@Component({
  selector: 'app-poi-similar',
  imports: [HorizontalScrollDirective, LoadErrorComponent, PoiCardComponent],
  template: `
    @if (failed()) {
      <app-load-error
        message="Impossibile caricare i luoghi simili"
        retryLabel="Riprova a caricare i luoghi simili"
        (retry)="retry.emit()"
      />
    } @else if (shown()) {
      <section>
        <h2>Simili in {{ regionName() }}</h2>
        <div
          appHorizontalScroll
          class="row scrollbar-on-hover"
          role="region"
          aria-label="Punti di interesse simili"
          tabindex="0"
        >
          @for (place of places(); track place.id) {
            <div class="slot">
              <app-poi-card [poi]="place" />
            </div>
          }
        </div>
      </section>
    }
  `,
  styleUrl: './poi-similar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PoiSimilarComponent {
  /** The places like it; fewer than two are not shown. */
  readonly places = input.required<PointOfInterest[]>();
  /** The region they are in, named in the heading. */
  readonly regionName = input.required<string>();
  /** Whether they could not be loaded, which is then said instead. */
  readonly failed = input.required<boolean>();
  /** The places that failed to load were asked for again. */
  readonly retry = output<void>();

  protected readonly shown = computed(() => this.places().length >= FEWEST_SHOWN);
}
