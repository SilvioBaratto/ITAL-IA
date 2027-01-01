import { ChangeDetectionStrategy, Component, DOCUMENT, inject, input } from '@angular/core';

import { CITATION_ATTRIBUTE, CITATION_CLASS, sourceAnchorId } from '../../shared/citation';
import { MarkdownPipe } from '../../shared/pipes/markdown.pipe';

const CITATION_HIGHLIGHT_MS = 1500;

/** The text of an answer, whose citations point out their source when pressed. */
@Component({
  selector: 'app-chat-answer-text',
  imports: [MarkdownPipe],
  template: `
    <div
      class="prose-chat"
      [innerHTML]="content() | markdown: messageId()"
      (click)="showSource($event)"
    ></div>
  `,
  styleUrl: './chat-answer-text.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAnswerTextComponent {
  private readonly document = inject(DOCUMENT);

  readonly content = input.required<string>();
  /** The id that the answer's list of sources is built on. */
  readonly messageId = input.required<string>();

  // One listener for them all: the citations are not elements of this template.
  protected showSource(event: Event): void {
    const button = (event.target as Element).closest(`.${CITATION_CLASS}`);
    const citation = button?.getAttribute(CITATION_ATTRIBUTE);
    const source = citation && this.document.getElementById(sourceAnchorId(citation));
    if (!source) return;

    source.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    // A highlight alone tells a keyboard or screen-reader user nothing. The scroll is already on
    // its way, and focusing would cut it short.
    source.querySelector('a')?.focus({ preventScroll: true });
    source.classList.add('citation-target-active');
    setTimeout(() => source.classList.remove('citation-target-active'), CITATION_HIGHLIGHT_MS);
  }
}
