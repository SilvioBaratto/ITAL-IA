import { ErrorHandler, inject, Injectable } from '@angular/core';
import { finalize, Observable } from 'rxjs';

import { PointOfInterest, poiCategoryToSavedCategory } from '../../../models/poi.model';
import { SaveItemRequest } from '../../../models/saved-item.model';
import { SavedItemsService } from '../../../services/saved-items.service';
import { ToastService } from '../../../services/toast.service';

function saveRequest(place: PointOfInterest, regionId: string): SaveItemRequest {
  return {
    name: place.name,
    category: poiCategoryToSavedCategory(place.category),
    region: regionId,
    description: place.description ?? '',
    address: place.address ?? undefined,
    mapsUrl: place.mapsUrl ?? undefined,
    website: place.websiteUrl ?? undefined,
    imageUrl: place.imageUrl ?? undefined,
  };
}

/** The bookmark of the place a page shows: whether it is saved, and saving or removing it. */
@Injectable()
export class PoiBookmarkService {
  private readonly savedItems = inject(SavedItemsService);
  private readonly toastService = inject(ToastService);
  private readonly errorHandler = inject(ErrorHandler);
  private pending = false;

  /**
   * Whether the place is among the saved ones, as far as the loaded list tells.
   *
   * @param place - the place asked about
   * @param regionId - the region it is saved under
   */
  isSaved(place: PointOfInterest, regionId: string): boolean {
    const category = poiCategoryToSavedCategory(place.category);
    return this.savedItems.isSaved(place.name, regionId, category);
  }

  /**
   * Saves the place, or removes it when it is saved. It does nothing while the previous change is
   * unanswered. A failure is told to the user and reported to the `ErrorHandler`.
   *
   * @param place - the place to save or remove
   * @param regionId - the region it is saved under
   */
  toggle(place: PointOfInterest, regionId: string): void {
    // The list changes before the server answers, so a second press would send the opposite
    // request while the first is still on its way.
    if (this.pending) return;
    this.pending = true;
    if (this.isSaved(place, regionId)) this.remove(place, regionId);
    else this.save(place, regionId);
  }

  private save(place: PointOfInterest, regionId: string): void {
    this.follow(
      this.savedItems.save(saveRequest(place, regionId)),
      `Impossibile salvare "${place.name}"`,
    );
  }

  private remove(place: PointOfInterest, regionId: string): void {
    const category = poiCategoryToSavedCategory(place.category);
    this.follow(
      this.savedItems.unsave(place.name, regionId, category),
      `Impossibile rimuovere "${place.name}" dai salvati`,
    );
  }

  private follow(change: Observable<unknown>, failure: string): void {
    change.pipe(finalize(() => (this.pending = false))).subscribe({
      // The service has already undone its change to the list, which alone would not say why.
      error: (error: unknown) => {
        this.errorHandler.handleError(error);
        this.toastService.showFailure(failure);
      },
    });
  }
}
