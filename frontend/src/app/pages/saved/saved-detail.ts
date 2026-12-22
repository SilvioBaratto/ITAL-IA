import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { LucideDynamicIcon } from '@lucide/angular';

import { SavedItem } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { icons } from '../../shared/icons';
import { SwipeToCloseDirective } from '../../shared/swipe-to-close/swipe-to-close.directive';
import { SavedCategoryBadgeComponent } from './saved-category';

/** What the detail is opened with, as the data of its dialog or bottom sheet. */
export interface SavedDetailData {
  item: SavedItem;
}

/** `removed` when the user asked to remove the place; nothing when they only closed the detail. */
export type SavedDetailResult = 'removed' | undefined;

/**
 * Everything known about one saved place, shown in a dialog or in a bottom sheet. It removes nothing
 * itself: it closes with a {@link SavedDetailResult} for the opener to act on.
 */
@Component({
  selector: 'app-saved-detail',
  imports: [
    NgTemplateOutlet,
    MatButton,
    MatIconButton,
    LucideDynamicIcon,
    SavedCategoryBadgeComponent,
    SwipeToCloseDirective,
  ],
  template: `
    @if (sheetRef) {
      <div class="saved-detail-swipe" appSwipeToClose (swipedDown)="close()">
        <span class="saved-detail-handle" aria-hidden="true"></span>
        <ng-container [ngTemplateOutlet]="detail" />
      </div>
    } @else {
      <ng-container [ngTemplateOutlet]="detail" />
    }

    <ng-template #detail>
      <div class="saved-detail-header">
        <div class="saved-detail-title">
          <app-saved-category-badge [category]="item.category" />
          <h2>{{ item.name }}</h2>
          <p class="saved-detail-region">
            <svg [lucideIcon]="icons.mapPin" strokeWidth="2" aria-hidden="true"></svg>
            {{ regionName }}
          </p>
        </div>
        <button matIconButton type="button" aria-label="Chiudi dettaglio" (click)="close()">
          <svg matButtonIcon [lucideIcon]="icons.x" strokeWidth="2" aria-hidden="true"></svg>
        </button>
      </div>

      <div class="saved-detail-body scroll-pane">
        @if (item.imageUrl) {
          <img class="saved-detail-image" [src]="item.imageUrl" [alt]="item.name" />
        }

        <section class="saved-detail-block">
          <h3>Descrizione</h3>
          <p>{{ item.description }}</p>
        </section>

        @if (item.address) {
          <section class="saved-detail-block">
            <h3>Indirizzo</h3>
            <p class="saved-detail-address">
              <svg [lucideIcon]="icons.mapPin" strokeWidth="2" aria-hidden="true"></svg>
              {{ item.address }}
            </p>
          </section>
        }

        <div class="saved-detail-actions">
          @if (item.mapsUrl) {
            <a
              matButton="tonal"
              class="saved-action is-maps"
              target="_blank"
              rel="noopener noreferrer"
              [href]="item.mapsUrl"
              [attr.aria-label]="'Apri ' + item.name + ' su Maps'"
            >
              <svg matButtonIcon [lucideIcon]="icons.map" strokeWidth="2" aria-hidden="true"></svg>
              Maps
            </a>
          }
          @if (item.website) {
            <a
              matButton="tonal"
              class="saved-action"
              target="_blank"
              rel="noopener noreferrer"
              [href]="item.website"
              [attr.aria-label]="'Sito web di ' + item.name"
            >
              <svg
                matButtonIcon
                [lucideIcon]="icons.globe"
                strokeWidth="2"
                aria-hidden="true"
              ></svg>
              Sito web
            </a>
          }
          <button
            matButton="tonal"
            type="button"
            class="saved-action"
            [attr.aria-label]="'Rimuovi ' + item.name + ' dai salvati'"
            (click)="close('removed')"
          >
            <svg
              matButtonIcon
              [lucideIcon]="icons.bookmark"
              strokeWidth="2"
              aria-hidden="true"
            ></svg>
            Rimuovi
          </button>
        </div>
      </div>
    </ng-template>
  `,
  styleUrl: './saved-detail.scss',
  // The sheet's surface belongs to the overlay, which scoped styles cannot reach.
  encapsulation: ViewEncapsulation.None,
  // The document is declared English, and the detail opens outside the page that says otherwise.
  host: { lang: 'it' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedDetailComponent {
  protected readonly icons = icons;
  private readonly dialogRef = inject<MatDialogRef<SavedDetailComponent, SavedDetailResult>>(
    MatDialogRef,
    { optional: true },
  );
  protected readonly sheetRef = inject<MatBottomSheetRef<SavedDetailComponent, SavedDetailResult>>(
    MatBottomSheetRef,
    { optional: true },
  );
  protected readonly item = (
    inject<SavedDetailData>(MAT_DIALOG_DATA, { optional: true }) ??
    inject<SavedDetailData>(MAT_BOTTOM_SHEET_DATA)
  ).item;
  protected readonly regionName = inject(RegionService).nameOf(this.item.region);
  private isClosing = false;

  protected close(result?: SavedDetailResult): void {
    if (this.isClosing) return;
    this.isClosing = true;
    // A closing dialog still hears Escape, whose empty result would replace this one.
    if (this.dialogRef) this.dialogRef.disableClose = true;
    this.dialogRef?.close(result);
    this.sheetRef?.dismiss(result);
  }
}
