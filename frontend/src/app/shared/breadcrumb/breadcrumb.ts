import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { icons } from '../icons';

/** One step of the path to a page; a step without a `route` is not a link. */
export interface BreadcrumbItem {
  label: string;
  route?: string;
}

/** The path to the current page, its last step, with long names cut short to fit one line. */
@Component({
  selector: 'app-breadcrumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideDynamicIcon],
  template: `
    <nav class="scroll-pane" aria-label="Percorso">
      <ol role="list">
        @for (crumb of crumbs(); track crumb.label; let last = $last) {
          <li>
            @if (last) {
              <span class="crumb-text is-current" aria-current="page">{{ crumb.label }}</span>
            } @else {
              @if (crumb.route) {
                <a [routerLink]="crumb.route">
                  <span class="crumb-text">{{ crumb.label }}</span>
                </a>
              } @else {
                <span class="crumb-text">{{ crumb.label }}</span>
              }
              <svg [lucideIcon]="icons.chevronRight" strokeWidth="2" aria-hidden="true"></svg>
            }
          </li>
        }
      </ol>
    </nav>
  `,
  styleUrl: './breadcrumb.scss',
})
export class BreadcrumbComponent {
  protected readonly icons = icons;
  /** The steps from the first page to the current one. */
  readonly crumbs = input.required<BreadcrumbItem[]>();
}
