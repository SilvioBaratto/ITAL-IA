import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { LucideDynamicIcon } from '@lucide/angular';

import { ExploreCategory } from '../../models/explore.model';
import { icons } from '../../shared/icons';
import { SkeletonComponent } from '../../shared/skeleton/skeleton';

const SKELETON_GROUP_COUNT = 4;
// Uneven, like the prompts they stand in for.
const SKELETON_PROMPT_WIDTHS = ['108px', '136px', '164px'];
const SKELETON_PROMPT_HEIGHT = '44px';
const SKELETON_PROMPT_RADIUS = '9999px';
const SKELETON_LABEL_WIDTH = '96px';
const SKELETON_LABEL_HEIGHT = '14px';

/** What the chat shows before the first question: the region and questions to start from. */
@Component({
  selector: 'app-chat-empty-state',
  imports: [MatButton, LucideDynamicIcon, SkeletonComponent],
  template: `
    <div class="intro animate-fade-in-up">
      <div class="flag" aria-hidden="true">&#127470;&#127481;</div>
      <h1>Scopri {{ regionName() }}</h1>

      @if (hasKb()) {
        <p class="lead">
          Chiedimi qualsiasi cosa su {{ regionName() }} — cultura, cibo, vino, eventi e gemme
          nascoste
        </p>
      } @else {
        <div class="knowledge-notice" role="status">
          <svg [lucideIcon]="icons.triangleAlert" aria-hidden="true"></svg>
          <span>
            La knowledge base per {{ regionName() }} è in preparazione. Posso comunque aiutarti con
            informazioni generali sulla regione.
          </span>
        </div>
      }

      <div class="sr-only" role="status" aria-live="polite">
        @if (loading()) {
          Caricamento suggerimenti in corso...
        }
      </div>

      @if (loading()) {
        <div class="groups" aria-hidden="true">
          @for (group of skeletonGroups; track group) {
            <div>
              <app-skeleton
                class="group-label"
                [width]="skeletonLabelWidth"
                [height]="skeletonLabelHeight"
              />
              <div class="prompts">
                @for (width of skeletonWidths; track width) {
                  <app-skeleton
                    [width]="width"
                    [height]="skeletonPromptHeight"
                    [radius]="skeletonPromptRadius"
                  />
                }
              </div>
            </div>
          }
        </div>
      } @else if (error()) {
        <div class="load-error" role="alert">
          <span>Impossibile caricare i suggerimenti</span>
          <button matButton type="button" (click)="retry.emit()">Riprova</button>
        </div>
      } @else if (prompts().length === 0) {
        <p class="lead">Scrivi una domanda per iniziare a esplorare {{ regionName() }}</p>
      } @else {
        <div class="groups">
          @for (group of prompts(); track group.id) {
            <div role="group" [attr.aria-labelledby]="'cat-' + group.id">
              <p class="group-label" [id]="'cat-' + group.id">{{ group.label }}</p>
              <div class="prompts">
                @for (suggested of group.prompts; track suggested.fullPrompt) {
                  <button
                    matButton="outlined"
                    type="button"
                    class="suggested-prompt"
                    (click)="prompt.emit(suggested.fullPrompt)"
                  >
                    {{ suggested.text }}
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './chat-empty-state.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEmptyStateComponent {
  protected readonly icons = icons;
  protected readonly skeletonGroups = Array.from(
    { length: SKELETON_GROUP_COUNT },
    (_, group) => group,
  );
  protected readonly skeletonWidths = SKELETON_PROMPT_WIDTHS;
  protected readonly skeletonPromptHeight = SKELETON_PROMPT_HEIGHT;
  protected readonly skeletonPromptRadius = SKELETON_PROMPT_RADIUS;
  protected readonly skeletonLabelWidth = SKELETON_LABEL_WIDTH;
  protected readonly skeletonLabelHeight = SKELETON_LABEL_HEIGHT;

  readonly regionName = input.required<string>();
  /** Whether the region has a knowledge base of its own to answer from. */
  readonly hasKb = input.required<boolean>();
  readonly prompts = input.required<ExploreCategory[]>();
  /** Set while the prompts are on their way. */
  readonly loading = input.required<boolean>();
  /** Set when the prompts could not be loaded. */
  readonly error = input.required<boolean>();

  /** The full text of the prompt the user chose. */
  readonly prompt = output<string>();
  readonly retry = output<void>();
}
