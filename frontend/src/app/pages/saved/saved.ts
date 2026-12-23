import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ErrorHandler,
  inject,
  signal,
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

import { SavedItem, SavedItemCategory, SaveItemRequest } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { SavedItemsService } from '../../services/saved-items.service';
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

/** The places the user has bookmarked, filtered by region and category. */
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
  host: { class: 'scroll-pane' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedPageComponent {
  private readonly savedItemsService = inject(SavedItemsService);
  private readonly regionService = inject(RegionService);
  private readonly toastService = inject(ToastService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly dialog = inject(MatDialog);
  private readonly windowSizeClass = inject(WindowSizeClassService).current;

  protected readonly icons = icons;
  protected readonly categories = SAVED_CATEGORIES;
  protected readonly allValue = ALL;
  protected readonly skeletonCards = Array.from({ length: SKELETON_CARD_COUNT }, (_, card) => card);
  protected readonly breadcrumbs: BreadcrumbItem[] = [{ label: 'Salvati' }];

  protected readonly loading = this.savedItemsService.loading;
  protected readonly loadingMore = this.savedItemsService.loadingMore;
  protected readonly error = this.savedItemsService.error;
  protected readonly hasSavedItems = this.savedItemsService.hasSavedItems;
  protected readonly hasMore = this.savedItemsService.hasMore;
  protected readonly total = this.savedItemsService.total;

  protected readonly categoryFilter = signal<SavedItemCategory | typeof ALL>(ALL);
  protected readonly regionFilter = signal<string>(ALL);

  private closeOpenDetail: (() => void) | null = null;

  protected readonly availableCategories = computed(() => [
    ...new Set(this.savedItemsService.savedItems().map((item) => item.category)),
  ]);

  protected readonly availableRegions = computed(() =>
    [...new Set(this.savedItemsService.savedItems().map((item) => item.region))]
      .map((id) => ({ id, name: this.regionName(id) }))
      .sort((first, second) => first.name.localeCompare(second.name, 'it')),
  );

  protected readonly filteredItems = computed(() => {
    const category = this.categoryFilter();
    const region = this.regionFilter();
    return this.savedItemsService
      .savedItems()
      .filter(
        (item) =>
          (category === ALL || item.category === category) &&
          (region === ALL || item.region === region),
      );
  });

  constructor() {
    // The detail lives in an overlay, which would outlive the page on a redirect such as sign-out.
    inject(DestroyRef).onDestroy(() => this.closeOpenDetail?.());
  }

  protected regionName(id: string): string {
    return this.regionService.nameOf(id);
  }

  protected selectCategory(change: MatChipListboxChange): void {
    this.categoryFilter.set(this.keepOneChosen(change, this.categoryFilter()));
  }

  protected selectRegion(change: MatChipListboxChange): void {
    this.regionFilter.set(this.keepOneChosen(change, this.regionFilter()));
  }

  protected resetFilters(): void {
    this.categoryFilter.set(ALL);
    this.regionFilter.set(ALL);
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

  protected loadMore(): void {
    const region = this.regionFilter();
    const category = this.categoryFilter();
    this.savedItemsService
      .loadMore(region === ALL ? undefined : region, category === ALL ? undefined : category)
      .subscribe({ error: this.failureReporter('Impossibile caricare altri elementi') });
  }

  protected removeItem(item: SavedItem): void {
    const request: SaveItemRequest = {
      name: item.name,
      category: item.category,
      region: item.region,
      description: item.description,
      address: item.address ?? undefined,
      mapsUrl: item.mapsUrl ?? undefined,
      website: item.website ?? undefined,
      imageUrl: item.imageUrl ?? undefined,
    };

    const undo = (): void => {
      this.savedItemsService.restore(request).subscribe({
        error: this.failureReporter(`Impossibile ripristinare "${item.name}"`, undo),
      });
    };

    // Before the request, so that the notice can never replace the report of its own failure.
    this.toastService.show(`"${item.name}" rimosso dai salvati`, undo, 'until-closed');
    this.savedItemsService.unsave(item.name, item.region, item.category).subscribe({
      error: this.failureReporter(`Impossibile rimuovere "${item.name}" dai salvati`, undo),
    });
  }

  // The service has already undone its change to the list, which alone would not say why.
  private failureReporter(message: string, voidedUndo?: () => void): (error: unknown) => void {
    return (error) => {
      this.errorHandler.handleError(error);
      this.toastService.showFailure(message, voidedUndo);
    };
  }

  // A listbox lets the chosen chip be pressed off, leaving the list filtered by a chip that no
  // longer looks chosen.
  private keepOneChosen<Filter>(change: MatChipListboxChange, current: Filter): Filter {
    if (change.value !== undefined) return change.value;
    change.source.value = current;
    return current;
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
