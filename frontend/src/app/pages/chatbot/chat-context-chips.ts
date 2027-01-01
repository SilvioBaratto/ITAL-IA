import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { GeolocationService } from '../../services/geolocation.service';
import { icons } from '../../shared/icons';
import { NavigationControlsService } from '../../shared/navigation/navigation-controls.service';

/**
 * What a question will be asked with: the region and the user's position, which can be shared from
 * here. Phones show both in their top bar, so the row only appears on wider windows.
 */
@Component({
  selector: 'app-chat-context-chips',
  imports: [MatButton, LucideDynamicIcon],
  template: `
    <span class="chip" #regionChip tabindex="-1">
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
        <span class="chip is-success" #positionChip tabindex="-1">
          <svg [lucideIcon]="icons.locate" aria-hidden="true"></svg>
          {{ geolocation.displayLocation() }}
        </span>
      } @else {
        <button
          matButton="outlined"
          type="button"
          [disabled]="geolocation.loading()"
          disabledInteractive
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
  protected readonly controls = inject(NavigationControlsService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  private readonly regionChip = viewChild.required<ElementRef<HTMLElement>>('regionChip');
  private readonly positionChip = viewChild<ElementRef<HTMLElement>>('positionChip');

  readonly regionName = input.required<string>();
  /** Whether the region has a knowledge base of its own to answer from. */
  readonly hasKb = input.required<boolean>();

  // A position or a refusal removes the pressed button, which would leave the focus nowhere.
  protected async locate(): Promise<void> {
    await this.controls.locate();
    afterNextRender(
      () => {
        // Focus that is somewhere was taken there while the position was on its way.
        if (this.document.activeElement !== this.document.body) return;
        (this.positionChip() ?? this.regionChip()).nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
