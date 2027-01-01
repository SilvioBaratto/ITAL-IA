import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  ErrorHandler,
  inject,
  Injector,
  linkedSignal,
} from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardActions } from '@angular/material/card';
import {
  MatChipLeadingIcon,
  MatChipListbox,
  MatChipListboxChange,
  MatChipOption,
} from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { Observable } from 'rxjs';

import { SavedItem, SavedItemCategory } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { placeKey, SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { BreadcrumbComponent, BreadcrumbItem } from '../../shared/breadcrumb/breadcrumb';
import { icons } from '../../shared/icons';
import { WindowSizeClassService } from '../../shared/layout/window-size-class.service';
import { SkeletonComponent } from '../../shared/skeleton/skeleton';
import { HorizontalScrollDirective } from '../../shared/utils/horizontal-scroll.directive';
import { SAVED_CATEGORIES, SavedCategoryBadgeComponent } from './saved-category';
import { SavedDetailComponent, SavedDetailData, SavedDetailResult } from './saved-detail';

/** The filter value that narrows nothing down. */
const ALL = 'all';
type CategoryFilter = SavedItemCategory | typeof ALL;

const SKELETON_CARD_COUNT = 6;
const DETAIL_DIALOG_WIDTH = '560px';
// The dialog's own limit of 80vw would narrow it in windows under 700px.
const DETAIL_DIALOG_MAX_WIDTH = '92vw';
const DETAIL_DIALOG_MAX_HEIGHT = '85dvh';
// The classes are styled by `saved-detail.scss`.
const DETAIL_DIALOG_CLASS = 'saved-detail-dialog';
const DETAIL_SHEET_CLASS = 'saved-detail-sheet';
// Naming a backdrop class replaces Material's, so its dimming one is named again.
const DETAIL_DIALOG_BACKDROP_CLASSES = ['cdk-overlay-dark-backdrop', 'saved-detail-backdrop'];

/** The places of the selected region that the user has bookmarked, filtered by category. */
@Component({
  selector: 'app-saved-page',
  imports: [
    RouterLink,
    MatButton,
    MatCard,
    MatCardActions,
    MatChipLeadingIcon,
    MatChipListbox,
    MatChipOption,
    LucideDynamicIcon,
    BreadcrumbComponent,
    SavedCategoryBadgeComponent,
    SkeletonComponent,
    HorizontalScrollDirective,
  ],
  templateUrl: './saved.html',
  styleUrl: './saved.scss',
  // The shell clips what overflows it, so the page has to scroll itself.
  host: { class: 'scroll-pane', tabindex: '-1' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedPageComponent {
  private readonly savedItemsService = inject(SavedItemsService);
  private readonly toastService = inject(ToastService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly dialog = inject(MatDialog);
  private readonly windowSizeClass = inject(WindowSizeClassService).current;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly icons = icons;
  protected readonly categories = SAVED_CATEGORIES;
  protected readonly allValue = ALL;
  protected readonly placeKey = placeKey;
  protected readonly skeletonCards = Array.from({ length: SKELETON_CARD_COUNT }, (_, card) => card);
  protected readonly breadcrumbs: BreadcrumbItem[] = [{ label: 'Salvati' }];

  protected readonly loading = this.savedItemsService.loading;
  protected readonly error = this.savedItemsService.error;
  protected readonly hasSavedItems = this.savedItemsService.hasSavedItems;
  protected readonly region = inject(RegionService).selectedRegion;

  protected readonly regionPlaces = computed(() => {
    const { id } = this.region();
    return this.savedItemsService.savedItems().filter((item) => item.region === id);
  });

  protected readonly elsewhereHint = computed(() => {
    const count = this.savedItemsService.total() - this.regionPlaces().length;
    return count === 1
      ? "Hai 1 luogo salvato in un'altra regione. Cambia regione per vederlo."
      : `Hai ${count} luoghi salvati in altre regioni. Cambia regione per vederli.`;
  });

  protected readonly availableCategories = computed(() => [
    ...new Set(this.regionPlaces().map((item) => item.category)),
  ]);

  // A filter whose last place has gone would leave the list empty with no chip to show why.
  protected readonly categoryFilter = linkedSignal<SavedItemCategory[], CategoryFilter>({
    source: this.availableCategories,
    computation: (available, previous) => {
      const chosen = previous?.value ?? ALL;
      return chosen !== ALL && available.includes(chosen) ? chosen : ALL;
    },
  });

  protected readonly filteredItems = computed(() => {
    const category = this.categoryFilter();
    return this.regionPlaces().filter((item) => category === ALL || item.category === category);
  });

  private closeOpenDetail: (() => void) | null = null;

  constructor() {
    // The detail lives in an overlay, which would outlive the page on a redirect such as sign-out.
    this.destroyRef.onDestroy(() => this.closeOpenDetail?.());
  }

  // A listbox lets the chosen chip be pressed off, leaving the list filtered by a chip that no
  // longer looks chosen.
  protected selectCategory(change: MatChipListboxChange): void {
    if (change.value === undefined) change.source.value = this.categoryFilter();
    else this.categoryFilter.set(change.value);
  }

  protected openDetail(item: SavedItem): void {
    // The card keeps focus until the detail has taken it, so a second key press still lands on it.
    if (this.closeOpenDetail) return;
    const options = { data: { item }, ariaLabel: item.name, autoFocus: 'first-heading' };

    if (this.windowSizeClass() === 'compact') {
      const sheet = this.bottomSheet.open<SavedDetailComponent, SavedDetailData, SavedDetailResult>(
        SavedDetailComponent,
        { ...options, panelClass: DETAIL_SHEET_CLASS },
      );
      this.trackDetail(item, () => sheet.dismiss(), sheet.afterDismissed());
      return;
    }

    const dialog = this.dialog.open<SavedDetailComponent, SavedDetailData, SavedDetailResult>(
      SavedDetailComponent,
      {
        ...options,
        width: DETAIL_DIALOG_WIDTH,
        maxWidth: DETAIL_DIALOG_MAX_WIDTH,
        maxHeight: DETAIL_DIALOG_MAX_HEIGHT,
        panelClass: DETAIL_DIALOG_CLASS,
        backdropClass: DETAIL_DIALOG_BACKDROP_CLASSES,
      },
    );
    this.trackDetail(item, () => dialog.close(), dialog.afterClosed());
  }

  protected retryLoad(): void {
    this.savedItemsService.reload();
  }

  protected removeFromCard(item: SavedItem, click: MouseEvent): void {
    // The second click of a double click lands on the card that has moved under the pointer.
    if (click.detail > 1) return;
    this.removeItem(item);
  }

  private removeItem(item: SavedItem): void {
    const position = this.positionOf(item);
    const undo = (): void => {
      this.savedItemsService.restore(item).subscribe({
        error: this.failureReporter(`Impossibile ripristinare "${item.name}"`, undo, undo),
      });
      // "Annulla" can be pressed after the page is left.
      if (!this.destroyRef.destroyed) this.recoverLostFocus(item);
    };

    // Before the request, so that the notice can never replace the report of its own failure.
    this.toastService.show(`"${item.name}" rimosso dai salvati`, undo, 'until-closed');
    this.savedItemsService.unsave(item.name, item.region, item.category).subscribe({
      error: this.failureReporter(`Impossibile rimuovere "${item.name}" dai salvati`, undo),
    });
    // The card that held the focus is leaving: the one that takes its position gets it.
    afterNextRender(() => this.focusCard(position), { injector: this.injector });
  }

  // "Annulla" can replace the empty state that the focus had just been returned to.
  private recoverLostFocus(item: SavedItem): void {
    afterNextRender(
      () => {
        const { activeElement, body } = this.host.ownerDocument;
        if (activeElement === body) this.focusCard(this.positionOf(item));
      },
      { injector: this.injector },
    );
  }

  private positionOf(item: SavedItem): number {
    const key = placeKey(item);
    return this.filteredItems().findIndex((listed) => placeKey(listed) === key);
  }

  private focusCard(position: number): void {
    const cards = this.host.querySelectorAll<HTMLElement>('.saved-card-open');
    const card = cards[Math.min(Math.max(position, 0), cards.length - 1)];
    (card ?? this.host.querySelector<HTMLElement>('.saved-empty-focus'))?.focus();
  }

  // The service has already undone its change to the list, which alone would not say why.
  private failureReporter(
    message: string,
    voidedUndo: () => void,
    retry?: () => void,
  ): (error: unknown) => void {
    return (error) => {
      this.errorHandler.handleError(error);
      this.toastService.showFailure(message, voidedUndo, retry);
    };
  }

  private trackDetail(
    item: SavedItem,
    close: () => void,
    closed: Observable<SavedDetailResult>,
  ): void {
    this.closeOpenDetail = close;
    closed.subscribe((result) => {
      this.closeOpenDetail = null;
      if (result === 'removed') this.removeItem(item);
    });
  }
}
