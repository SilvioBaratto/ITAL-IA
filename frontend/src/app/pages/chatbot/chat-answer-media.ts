import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';

import { RichContent } from '../../models/chat.model';
import { icons } from '../../shared/icons';
import { ChatBookmarkButtonComponent } from './chat-bookmark-button';

/**
 * The pictures, links and places of an answer, each with a bookmark when it has a name to be saved
 * under. Their addresses come from the model and reach the page only through bindings, which
 * Angular sanitises.
 */
@Component({
  selector: 'app-chat-answer-media',
  imports: [ChatBookmarkButtonComponent, LucideDynamicIcon],
  template: `
    @if (richContent().images.length) {
      <div class="images">
        @for (image of richContent().images; track $index) {
          <div class="image">
            @if (!failedImages().has(image.url)) {
              <a
                class="image-link"
                target="_blank"
                rel="noopener"
                [href]="image.url"
                [attr.aria-label]="
                  image.alt.trim() ? 'Apri immagine: ' + image.alt : 'Apri immagine'
                "
              >
                <img
                  loading="lazy"
                  [src]="image.url"
                  [alt]="image.alt"
                  (error)="leaveOut(image.url)"
                />
              </a>
            }
            @if (image.alt) {
              <div class="image-caption">
                <p>{{ image.alt }}</p>
                <app-chat-bookmark-button
                  kind="image"
                  [name]="image.alt"
                  [url]="image.url"
                  [richContent]="richContent()"
                />
              </div>
            }
          </div>
        }
      </div>
    }

    @if (richContent().links.length) {
      <div class="links">
        @for (link of richContent().links; track $index) {
          <span class="link-pill">
            <a target="_blank" rel="noopener" [href]="link.url">
              <svg [lucideIcon]="icons.externalLink" strokeWidth="2" aria-hidden="true"></svg>
              {{ link.text }}
            </a>
            @if (link.text) {
              <app-chat-bookmark-button
                kind="link"
                [name]="link.text"
                [url]="link.url"
                [richContent]="richContent()"
              />
            }
          </span>
        }
      </div>
    }

    @if (richContent().map_links.length) {
      <div class="places">
        @for (place of richContent().map_links; track $index) {
          <div class="place">
            <a target="_blank" rel="noopener" [href]="place.maps_url">
              <svg [lucideIcon]="icons.mapPin" aria-hidden="true"></svg>
              <span class="place-text">
                <span class="place-name">{{ place.place_name }}</span>
                <span class="place-address">{{ place.address }}</span>
              </span>
            </a>
            @if (place.place_name) {
              <app-chat-bookmark-button
                kind="map"
                [name]="place.place_name"
                [url]="place.maps_url"
                [richContent]="richContent()"
              />
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: './chat-answer-media.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAnswerMediaComponent {
  protected readonly icons = icons;
  readonly richContent = input.required<RichContent>();
  protected readonly failedImages = signal<ReadonlySet<string>>(new Set());

  protected leaveOut(url: string): void {
    this.failedImages.update((failed) => new Set(failed).add(url));
  }
}
