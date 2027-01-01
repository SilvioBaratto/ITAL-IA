import { ErrorHandler, inject, Injectable } from '@angular/core';
import { finalize, Observable } from 'rxjs';

import { PointOfInterest, poiCategoryToSavedCategory } from '../../../models/poi.model';
import { SaveItemRequest } from '../../../models/saved-item.model';
import { isSendableAddress, SavedItemsService } from '../../../services/saved-items.service';
import { ToastService } from '../../../services/toast.service';

const UNSENDABLE_ADDRESS_MESSAGE = 'Place saved without an address: the API would refuse it';

/** The bookmark of the place a page shows: whether it is saved, and saving or removing it. */
@Injectable()
export class PoiBookmarkService {
  private readonly savedItems = inject(SavedItemsService);
  private readonly toastService = inject(ToastService);
  private readonly errorHandler = inject(ErrorHandler);
  private pending = false;

  /**
   * Whether the place is among the saved ones of the region, under whichever category.
   *
   * @param place - the place asked about
   * @param regionId - the region it is saved under
   */
  isSaved(place: PointOfInterest, regionId: string): boolean {
    return !!this.savedItems.find(place.name, regionId);
  }

  /**
   * Saves the place, or removes it when it is saved. It does nothing while the previous change is
   * unanswered, nor before the saved places are known, where a press loads them again if that had
   * failed. A failure is told to the user and reported to the `ErrorHandler`.
   *
   * @param place - the place to save or remove
   * @param regionId - the region it is saved under
   */
  toggle(place: PointOfInterest, regionId: string): void {
    // The list changes before the server answers, so a second press of a double click would
    // reverse the first.
    if (this.pending) return;
    // Saving a place not known to be saved would overwrite what is kept about it.
    if (!this.savedItems.loaded()) {
      if (this.savedItems.error()) this.savedItems.reload();
      return;
    }
    this.pending = true;
    if (this.isSaved(place, regionId)) this.remove(place, regionId);
    else this.save(place, regionId);
  }

  private save(place: PointOfInterest, regionId: string): void {
    this.follow(
      this.savedItems.save(this.saveRequest(place, regionId)),
      `Impossibile salvare "${place.name}"`,
    );
  }

  private remove(place: PointOfInterest, regionId: string): void {
    const { name, region, category } = this.savedItems.find(place.name, regionId)!;
    this.follow(
      this.savedItems.unsave(name, region, category),
      `Impossibile rimuovere "${place.name}" dai salvati`,
    );
  }

  private saveRequest(place: PointOfInterest, regionId: string): SaveItemRequest {
    return {
      name: place.name,
      category: poiCategoryToSavedCategory(place.category),
      region: regionId,
      // The API requires one, and a place can come without.
      description: place.description?.trim() || place.name,
      address: place.address ?? undefined,
      mapsUrl: this.sendable(place.mapsUrl),
      website: this.sendable(place.websiteUrl),
      imageUrl: this.sendable(place.imageUrl),
    };
  }

  // The addresses come from a model's reading of the web, and one the API refuses fails the save.
  private sendable(url: string | null): string | undefined {
    if (!url) return undefined;
    if (isSendableAddress(url)) return url;
    this.errorHandler.handleError(new Error(UNSENDABLE_ADDRESS_MESSAGE));
    return undefined;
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
