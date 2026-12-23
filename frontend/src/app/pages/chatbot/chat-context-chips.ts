import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { GeolocationService } from '../../services/geolocation.service';
import { icons } from '../../shared/icons';

/**
 * What a question will be asked with: the region and the user's position, which can be shared from
 * here. Phones show both in their top bar, so the row only appears on wider windows.
 */
@Component({
  selector: 'app-chat-context-chips',
  imports: [MatButton, LucideDynamicIcon],
  template: `
    <span class="chip">
      <svg [lucideIcon]="icons.mapPin" aria-hidden="true"></svg>
      {{ regionName() }}
    </span>

    @if (!hasKb()) {
      <span class="chip is-warning">
        <svg [lucideIcon]="icons.triangleAlert" aria-hidden="true"></svg>
        Knowledge base in arrivo
      </span>
    }

    @if (geolocation.isAvailable() && !geolocation.isDenied()) {
      @if (geolocation.hasPosition()) {
        <span class="chip is-success">
          <svg [lucideIcon]="icons.locate" aria-hidden="true"></svg>
          {{ geolocation.displayLocation() }}
        </span>
      } @else {
        <button
          matButton="outlined"
          type="button"
          [disabled]="geolocation.loading()"
          (click)="locate()"
        >
          <svg
            matButtonIcon
            [lucideIcon]="geolocation.loading() ? icons.loader : icons.locate"
            [class]="geolocation.loading() ? 'app-spin' : ''"
            aria-hidden="true"
          ></svg>
          {{ geolocation.loading() ? 'Localizzazione...' : 'Usa la mia posizione' }}
        </button>
      }
    }
  `,
  styleUrl: './chat-context-chips.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContextChipsComponent {
  protected readonly icons = icons;
  protected readonly geolocation = inject(GeolocationService);

  readonly regionName = input.required<string>();
  /** Whether the region has a knowledge base of its own to answer from. */
  readonly hasKb = input.required<boolean>();

  protected locate(): void {
    // A refusal is kept on the service, which takes the button away; a timeout leaves it to retry.
    this.geolocation.getCurrentPosition().catch(() => undefined);
  }
}
