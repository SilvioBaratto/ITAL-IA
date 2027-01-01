import { ErrorHandler, inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { RichContent } from '../../models/chat.model';
import { SavedItem, SavedItemCategory, SaveItemRequest } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { isSendableAddress, SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { cutToLength } from '../../shared/cut-to-length';

/** The kinds of thing in an answer that can be bookmarked. */
export type BookmarkKind = 'image' | 'link' | 'map';

/** Something in an answer, as a bookmark of it needs it. */
export interface BookmarkTarget {
  kind: BookmarkKind;
  name: string;
  url: string;
  /**
   * The answer's rich content, whose own categories win over those guessed from the name and which
   * has the street address of a place on a map.
   */
  richContent?: RichContent;
}

const URL_FIELD = { image: 'imageUrl', link: 'website', map: 'mapsUrl' } as const;

// The API refuses a bookmark whose name or street address goes beyond these.
const NAME_MAX_LENGTH = 500;
const STREET_ADDRESS_MAX_LENGTH = 500;
const UNSENDABLE_ADDRESS_MESSAGE = 'Bookmark saved without its address: the API would refuse it';

// "bar", "tour" and "vino" have to stand alone, or "Barcis" would be a bar.
const NAME_CATEGORIES: [SavedItemCategory, RegExp][] = [
  ['RESTAURANT', /ristorante|osteria|trattoria|(?<!\p{L})bar(?!\p{L})|café|cafe|pizzeria|locanda/u],
  ['MUSEUM', /museo|galleria|pinacoteca|fondazione|mostra/u],
  ['EVENT', /festival|evento|sagra|fiera|concerto|mercato/u],
  [
    'WINE',
    /cantina|(?<!\p{L})vino(?!\p{L})|viticolt|enoteca|winery|vigna|friulano|collio|ribolla/u,
  ],
  [
    'EXPERIENCE',
    /(?<!\p{L})tour(?!\p{L})|escursione|trekking|esperienza|attività|degustazione|crociera/u,
  ],
];

const removalFailure = (name: string) => `Impossibile rimuovere "${name}" dai salvati`;

// The name a thing is saved under, which is also the one it has to be looked up by.
const savedName = (name: string) => cutToLength(name, NAME_MAX_LENGTH);

function streetAddress({ name, url, richContent }: BookmarkTarget): string | undefined {
  const place = richContent?.map_links?.find(
    (link) => link.place_name === name && link.maps_url === url,
  );
  return place?.address ? cutToLength(place.address, STREET_ADDRESS_MAX_LENGTH) : undefined;
}

/**
 * The bookmarks offered inside chat answers. It belongs to the app rather than to the chat page,
 * because a notice's "Annulla" can be pressed after the page is left.
 */
@Injectable({ providedIn: 'root' })
export class ChatBookmarksService {
  private readonly savedItems = inject(SavedItemsService);
  private readonly regionService = inject(RegionService);
  private readonly toastService = inject(ToastService);
  private readonly errorHandler = inject(ErrorHandler);
  /** The last change asked of each place that the server has not answered yet. */
  private readonly unanswered = new Map<string, Observable<unknown>>();

  /** False until the saved places are known, when no thing can be told to be saved or not. */
  readonly ready = this.savedItems.loaded;

  /**
   * @param name - what the thing is called
   * @param richContent - the answer it appears in
   * @returns the category it is saved under
   */
  categoryOf(name: string, richContent?: RichContent): SavedItemCategory {
    const lowerName = name.toLowerCase();
    const given = richContent?.item_categories?.find(
      (entry) => entry.name.toLowerCase() === lowerName,
    );
    if (given) return given.category;
    return NAME_CATEGORIES.find(([, pattern]) => pattern.test(lowerName))?.[0] ?? 'PLACE';
  }

  /** Whether it is saved in the selected region, under whichever category. */
  isSaved(name: string): boolean {
    const region = this.regionService.selectedRegion().id;
    return !!this.savedItems.find(savedName(name), region);
  }

  /**
   * Saves the thing, or removes it when it is saved, and offers to undo that. It does nothing while
   * the previous change of it is unanswered, nor before `ready`, where a press loads the saved
   * places again if that had failed. A failure is told to the user and reported.
   *
   * @param target - the thing to save or remove; a name longer than the API takes is shortened, and
   *   an address it would refuse is left out and reported
   */
  toggle(target: BookmarkTarget): void {
    // Saving a thing not known to be saved would overwrite what is kept about it.
    if (!this.ready()) {
      if (this.savedItems.error()) this.savedItems.reload();
      return;
    }
    const name = savedName(target.name);
    const region = this.regionService.selectedRegion().id;
    const key = `${name}:${region}`;
    // The list changes before the server answers, so a second press of a double click would
    // reverse the first.
    if (this.unanswered.has(key)) return;

    const saved = this.savedItems.find(name, region);
    if (saved) this.removeWithUndo(key, saved);
    else this.saveWithUndo(key, this.requestFor(target, region));
  }

  private requestFor(target: BookmarkTarget, region: string): SaveItemRequest {
    const shortened = savedName(target.name);
    return {
      name: shortened,
      category: this.categoryOf(target.name, target.richContent),
      region,
      // The API requires one, and the name is all that an answer says about the thing.
      description: shortened,
      ...(target.kind === 'map' && { address: streetAddress(target) }),
      ...this.linkOf(target),
    };
  }

  private linkOf({ kind, url }: BookmarkTarget): Partial<SaveItemRequest> {
    if (isSendableAddress(url)) return { [URL_FIELD[kind]]: url };
    this.errorHandler.handleError(new Error(UNSENDABLE_ADDRESS_MESSAGE));
    return {};
  }

  private saveWithUndo(key: string, item: SaveItemRequest): void {
    const undo = () =>
      this.send(
        key,
        this.savedItems.unsave(item.name, item.region, item.category),
        removalFailure(item.name),
      );
    // Before the request, so that the notice can never replace the report of its own failure.
    this.toastService.show('Aggiunto ai salvati', undo);
    this.send(key, this.savedItems.save(item), `Impossibile salvare "${item.name}"`, undo);
  }

  private removeWithUndo(key: string, item: SavedItem): void {
    const restore = () =>
      this.send(
        key,
        this.savedItems.restore(item),
        `Impossibile ripristinare "${item.name}"`,
        restore,
        restore,
      );
    this.toastService.show('Rimosso dai salvati', restore);
    this.send(
      key,
      this.savedItems.unsave(item.name, item.region, item.category),
      removalFailure(item.name),
      restore,
    );
  }

  private send(
    key: string,
    change$: Observable<unknown>,
    failure: string,
    voidedUndo?: () => void,
    retry?: () => void,
  ): void {
    // Changes of one place are answered in order, so only the last one frees it.
    const forget = () => {
      if (this.unanswered.get(key) === change$) this.unanswered.delete(key);
    };
    this.unanswered.set(key, change$);
    change$.subscribe({
      complete: forget,
      // The service has already undone its change to the list, which alone would not say why.
      error: (error: unknown) => {
        forget();
        this.errorHandler.handleError(error);
        this.toastService.showFailure(failure, voidedUndo, retry);
      },
    });
  }
}
