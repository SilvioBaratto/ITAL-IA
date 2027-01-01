import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';

import { ChatMessage } from '../../models/chat.model';
import { citationKey, sourceAnchorId } from '../../shared/citation';
import { icons } from '../../shared/icons';
import { ChatAnswerMediaComponent } from './chat-answer-media';
import { ChatAnswerTextComponent } from './chat-answer-text';

/** One answer of the assistant: its text, its rich content and, while it streams, its progress. */
@Component({
  selector: 'app-chat-answer',
  imports: [ChatAnswerMediaComponent, ChatAnswerTextComponent, LucideDynamicIcon],
  template: `
    <span class="sr-only">Risposta:</span>

    @if (message().content) {
      <app-chat-answer-text [content]="message().content" [messageId]="message().id" />
    }

    @if (message().isStreaming) {
      @if (message().content) {
        <span class="cursor" aria-hidden="true"></span>
      } @else {
        <div class="typing" aria-hidden="true"><span></span><span></span><span></span></div>
      }
    }

    @if (message().richContent; as rich) {
      <app-chat-answer-media [richContent]="rich" />

      @for (table of rich.tables; track $index) {
        <div class="table-scroll">
          <table>
            @if (table.title) {
              <caption>
                {{
                  table.title
                }}
              </caption>
            }
            <thead>
              <tr>
                @for (header of table.headers; track $index) {
                  <th scope="col">{{ header }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of table.rows; track $index) {
                <tr>
                  @for (cell of row; track $index) {
                    <td>{{ cell }}</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (rich.sources.length && !message().isStreaming) {
        <div class="sources">
          <div class="sources-label">Fonti</div>
          <ol role="list" aria-label="Fonti citate">
            @for (source of rich.sources; track $index) {
              <li [id]="sourceId($index + 1)">
                <a target="_blank" rel="noopener" [href]="source.url" [attr.title]="source.title">
                  <span class="source-chip">
                    <span class="source-number" aria-hidden="true">{{ $index + 1 }}</span>
                    <svg [lucideIcon]="icons.fileText" strokeWidth="2" aria-hidden="true"></svg>
                    <span class="source-title">{{ source.title }}</span>
                  </span>
                </a>
              </li>
            }
          </ol>
        </div>
      }
    }
  `,
  styleUrl: './chat-answer.scss',
  host: { class: 'animate-fade-in-up' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAnswerComponent {
  protected readonly icons = icons;
  readonly message = input.required<ChatMessage>();

  protected sourceId(source: number): string {
    return sourceAnchorId(citationKey(this.message().id, source));
  }
}
