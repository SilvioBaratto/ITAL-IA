import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  OnChanges,
  output,
  viewChildren,
} from '@angular/core';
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
    <div appHorizontalScroll class="row">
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
export class CategoryChipsComponent implements OnChanges {
  readonly chips = input.required<CategoryChip[]>();
  readonly chosen = input.required<CategoryFilter>();

  /** Another filter was picked. */
  readonly chosenChange = output<CategoryFilter>();

  private readonly options = viewChildren(MatChipOption);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  // New numbers can reorder the chips, and an element that is moved loses the focus. Angular calls
  // this before it draws the new row, while the focus is still where it was.
  ngOnChanges(): void {
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !this.host.nativeElement.contains(focused)) return;
    afterNextRender(() => focused.focus({ preventScroll: true }), { injector: this.injector });
  }

  /**
   * Moves the focus to the chip of a filter, bringing it into view.
   *
   * @param filter - one of the filters on offer; another one is ignored
   */
  focus(filter: CategoryFilter): void {
    this.options()
      .find((option) => option.value === filter)
      ?.focus();
  }

  protected choose({ value }: MatChipListboxChange): void {
    if (value) this.chosenChange.emit(value as CategoryFilter);
  }

  // Pressing the chosen chip again would otherwise leave no category chosen.
  protected keepChosen({ isUserInput, selected, source }: MatChipSelectionChange): void {
    if (isUserInput && !selected) source.select();
  }
}
