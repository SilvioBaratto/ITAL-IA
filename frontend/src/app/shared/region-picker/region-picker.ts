import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatIconButton } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import {
  MatListItemTitle,
  MatListOption,
  MatListSubheaderCssMatStyler,
  MatSelectionList,
} from '@angular/material/list';
import { LucideDynamicIcon } from '@lucide/angular';

import { RegionGroup } from '../../models/region.model';
import { RegionService } from '../../services/region.service';
import { icons } from '../icons';
import { SwipeToCloseDirective } from '../swipe-to-close/swipe-to-close.directive';

/** The picker's heading, which also names the sheet or dialog that holds it. */
export const REGION_PICKER_TITLE = 'Scegli la regione';

const GROUPS: readonly { key: RegionGroup; label: string }[] = [
  { key: 'nord', label: 'Nord' },
  { key: 'centro', label: 'Centro' },
  { key: 'sud', label: 'Sud' },
  { key: 'isole', label: 'Isole' },
];

// Apostrophes, straight or curled by a phone's keyboard, hyphens and spaces all part two words of a
// name, and people mix them up.
const WORD_SEPARATORS = /[‘’'\-\s]+/g;

const searchableForm = (text: string) => text.toLowerCase().replace(WORD_SEPARATORS, ' ').trim();

/**
 * Searchable list of the Italian regions, grouped by macro-area. Choosing one makes it the current
 * region and closes the bottom sheet or dialog that holds the picker.
 */
@Component({
  selector: 'app-region-picker',
  imports: [
    NgTemplateOutlet,
    MatFormField,
    MatIconButton,
    MatInput,
    MatLabel,
    MatListItemTitle,
    MatListOption,
    MatListSubheaderCssMatStyler,
    MatSelectionList,
    LucideDynamicIcon,
    SwipeToCloseDirective,
  ],
  template: `
    @if (sheetRef) {
      <div class="region-picker-swipe" appSwipeToClose (swipedDown)="close()">
        <span class="region-picker-handle" aria-hidden="true"></span>
        <ng-container [ngTemplateOutlet]="picker" />
      </div>
    } @else {
      <ng-container [ngTemplateOutlet]="picker" />
    }

    <ng-template #picker>
      <div class="region-picker-header">
        <h2>{{ title }}</h2>
        <button matIconButton type="button" aria-label="Chiudi" (click)="close()">
          <svg matButtonIcon [lucideIcon]="icons.x" aria-hidden="true"></svg>
        </button>
      </div>

      <mat-form-field class="region-picker-search" appearance="outline" subscriptSizing="dynamic">
        <mat-label>Cerca regione</mat-label>
        <input
          matInput
          cdkFocusInitial
          type="search"
          autocomplete="off"
          [value]="query()"
          (input)="search($event)"
          (keydown.enter)="pickSoleMatch($event)"
          (keydown.arrowdown)="focusOption($event, 0)"
          (keydown.arrowup)="focusOption($event, -1)"
        />
      </mat-form-field>

      <div class="region-picker-list scroll-pane">
        <mat-selection-list
          aria-label="Regioni"
          [multiple]="false"
          [hideSingleSelectionIndicator]="true"
          (selectionChange)="pick($event.options[0].value)"
        >
          @for (group of groups(); track group.key) {
            <div role="group" [attr.aria-labelledby]="'region-picker-' + group.key">
              <div matSubheader role="presentation" [id]="'region-picker-' + group.key">
                {{ group.label }}
              </div>
              @for (region of group.regions; track region.id) {
                <!-- The list makes only some options focusable, and reports no change when the
                     current one is chosen again. -->
                <mat-list-option
                  tabindex="-1"
                  [value]="region.id"
                  [selected]="region.id === selectedRegion().id"
                  (click)="pick(region.id)"
                  (keydown.enter)="pick(region.id)"
                >
                  <!-- One row in the title: a list option has no trailing text slot. -->
                  <span matListItemTitle>
                    <span class="region-picker-row">
                      <span>{{ region.name }}</span>
                      <span class="region-picker-meta">
                        @if (!region.hasKB) {
                          <span>In arrivo</span>
                        }
                        @if (region.id === selectedRegion().id) {
                          <svg [lucideIcon]="icons.check" strokeWidth="2" aria-hidden="true"></svg>
                        }
                      </span>
                    </span>
                  </span>
                </mat-list-option>
              }
            </div>
          }
        </mat-selection-list>
        <!-- Always in the page: a screen reader skips a live region that arrives with its text. -->
        <div role="status">
          @if (groups().length === 0) {
            <p class="region-picker-empty">Nessuna regione trovata</p>
          }
        </div>
      </div>
    </ng-template>
  `,
  styleUrl: './region-picker.scss',
  // The sheet's surface belongs to the overlay, which scoped styles cannot reach.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegionPickerComponent {
  protected readonly icons = icons;
  protected readonly title = REGION_PICKER_TITLE;
  private readonly regionService = inject(RegionService);
  private readonly dialogRef = inject(MatDialogRef, { optional: true });
  protected readonly sheetRef = inject(MatBottomSheetRef, { optional: true });
  private readonly options = viewChildren(MatListOption);
  private isClosed = false;

  protected readonly selectedRegion = this.regionService.selectedRegion;
  protected readonly query = signal('');

  private readonly matches = computed(() => {
    const query = searchableForm(this.query());
    return this.regionService
      .regions()
      .filter((region) => searchableForm(region.name).includes(query));
  });

  protected readonly groups = computed(() =>
    GROUPS.map((group) => ({
      ...group,
      regions: this.matches().filter((region) => region.group === group.key),
    })).filter((group) => group.regions.length > 0),
  );

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected pickSoleMatch(event: Event): void {
    const matches = this.matches();
    if (matches.length !== 1) return;
    // The dialog hands the focus back to its trigger, which this key press must not reach.
    event.preventDefault();
    this.pick(matches[0].id);
  }

  protected focusOption(event: Event, position: number): void {
    event.preventDefault();
    this.options().at(position)?.focus();
  }

  protected pick(regionId: string): void {
    this.regionService.selectRegion(regionId);
    this.close();
  }

  protected close(): void {
    // One click reaches both the option and the list's selection change.
    if (this.isClosed) return;
    this.isClosed = true;
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
