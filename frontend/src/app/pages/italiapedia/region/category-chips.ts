import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  MatChipListbox,
  MatChipListboxChange,
  MatChipOption,
  MatChipSelectionChange,
} from '@angular/material/chips';

import { HorizontalScrollDirective } from '../../../shared/utils/horizontal-scroll.directive';
import { CategoryChip, CategoryFilter } from './category-sections';

/** The row of category filters, of which exactly one is chosen. */
@Component({
  selector: 'app-category-chips',
  imports: [HorizontalScrollDirective, MatChipListbox, MatChipOption],
  template: `
    <div appHorizontalScroll class="row scrollbar-on-hover">
      <mat-chip-listbox
        aria-label="Categorie"
        hideSingleSelectionIndicator
        [value]="chosen()"
        (change)="choose($event)"
      >
        @for (chip of chips(); track chip.filter) {
          <mat-chip-option [value]="chip.filter" (selectionChange)="keepChosen($event)">
            {{ chip.label }}
            @if (chip.count !== null) {
              <span class="count">{{ chip.count }}</span>
            }
          </mat-chip-option>
        }
      </mat-chip-listbox>
    </div>
  `,
  styleUrl: './category-chips.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryChipsComponent {
  readonly chips = input.required<CategoryChip[]>();
  readonly chosen = input.required<CategoryFilter>();

  /** Another filter was picked. */
  readonly chosenChange = output<CategoryFilter>();

  protected choose({ value }: MatChipListboxChange): void {
    if (value) this.chosenChange.emit(value as CategoryFilter);
  }

  // Pressing the chosen chip again would otherwise leave no category chosen.
  protected keepChosen({ isUserInput, selected, source }: MatChipSelectionChange): void {
    if (isUserInput && !selected) source.select();
  }
}
