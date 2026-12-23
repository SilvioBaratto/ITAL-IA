import { ErrorHandler, inject, Injectable } from '@angular/core';
import { Observable, share, tap } from 'rxjs';

import { RichContent } from '../../models/chat.model';
import { SavedItemCategory, SaveItemRequest } from '../../models/saved-item.model';
import { RegionService } from '../../services/region.service';
import { SavedItemsService } from '../../services/saved-items.service';
import { ToastService } from '../../services/toast.service';
import { cutToLength } from '../../shared/cut-to-length';

/** The kinds of thing in an answer that can be bookmarked. */
export type BookmarkKind = 'image' | 'link' | 'map';

/** Something in an answer, as a bookmark of it needs it. */
export interface BookmarkTarget {
  kind: BookmarkKind;
  name: string;
  url: string;
  /** The answer's rich content, whose own categories win over those guessed from the name. */
  richContent?: RichContent;
}

const URL_FIELD = { image: 'imageUrl', link: 'website', map: 'mapsUrl' } as const;

// The API refuses a bookmark whose name or address goes beyond these.
const NAME_MAX_LENGTH = 500;
const URL_MAX_LENGTH = 1000;
// It takes an address only with its scheme and both slashes written out.
const ABSOLUTE_WEB_ADDRESS = /^https?:\/\//i;
const UNSENDABLE_ADDRESS_MESSAGE = 'Bookmark saved without its address: the API would refuse it';

const NAME_CATEGORIES: [SavedItemCategory, RegExp][] = [
  ['RESTAURANT', /ristorante|osteria|trattoria|bar|café|cafe|pizzeria|locanda/],
  ['MUSEUM', /museo|galleria|pinacoteca|fondazione|mostra/],
  ['EVENT', /festival|evento|sagra|fiera|concerto|mercato/],
  ['WINE', /cantina|vino|viticolt|enoteca|winery|vigna|friulano|collio|ribolla/],
  ['EXPERIENCE', /tour|escursione|trekking|esperienza|attività|degustazione|crociera/],
];

const removalFailure = (name: string) => `Impossibile rimuovere "${name}" dai preferiti`;

// The name a thing is saved under, which is also the one it has to be looked up by.
const savedName = (name: string) => cutToLength(name, NAME_MAX_LENGTH);

function isSendable(url: string): boolean {
  return url.length <= URL_MAX_LENGTH && ABSOLUTE_WEB_ADDRESS.test(url) && URL.canParse(url);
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
  /** The changes the server has not answered yet, by the item they change. */
  private readonly unanswered = new Map<string, Observable<unknown>>();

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

  /** Whether it is among the saved items of the selected region, as far as the loaded list tells. */
  isSaved(name: string, category: SavedItemCategory): boolean {
    const region = this.regionService.selectedRegion().id;
    return this.savedItems.isSaved(savedName(name), region, category);
  }

  /**
   * Saves the thing, or removes it when it is saved, and offers to undo that. It does nothing while
   * the previous change of it is unanswered. A failure is told to the user and reported.
   *
   * @param target - the thing to save or remove; a name longer than the API takes is shortened, and
   *   an address it would refuse is left out and reported
   */
  toggle(target: BookmarkTarget): void {
    const item = this.requestFor(target);
    const key = `${item.name}:${item.region}:${item.category}`;
    // The list changes before the server answers, so a second press would send the opposite
    // request while the first is still on its way.
    if (this.unanswered.has(key)) return;

    if (this.isSaved(item.name, item.category)) this.removeWithUndo(key, item);
    else this.saveWithUndo(key, item);
  }

  private requestFor({ kind, name, url, richContent }: BookmarkTarget): SaveItemRequest {
    const shortened = savedName(name);
    return {
      name: shortened,
      category: this.categoryOf(name, richContent),
      region: this.regionService.selectedRegion().id,
      description: shortened,
      ...this.addressOf(kind, url),
    };
  }

  private addressOf(kind: BookmarkKind, url: string): Partial<SaveItemRequest> {
    if (isSendable(url)) return { [URL_FIELD[kind]]: url };
    this.errorHandler.handleError(new Error(UNSENDABLE_ADDRESS_MESSAGE));
    return {};
  }

  private saveWithUndo(key: string, item: SaveItemRequest): void {
    const undo = () =>
      this.onceAnswered(key, () => this.send(key, this.unsave(item), removalFailure(item.name)));
    // Before the request, so that the notice can never replace the report of its own failure.
    this.toastService.show('Salvato nei preferiti', undo);
    this.send(key, this.savedItems.save(item), `Impossibile salvare "${item.name}"`, undo);
  }

  private removeWithUndo(key: string, item: SaveItemRequest): void {
    const restore = () =>
      this.send(key, this.savedItems.restore(item), `Impossibile ripristinare "${item.name}"`);
    const undo = () => this.onceAnswered(key, restore);
    this.toastService.show('Rimosso dai preferiti', undo);
    this.send(key, this.unsave(item), removalFailure(item.name), undo);
  }

  private unsave({ name, region, category }: SaveItemRequest): Observable<void> {
    return this.savedItems.unsave(name, region, category);
  }

  private send(
    key: string,
    change$: Observable<unknown>,
    failure: string,
    voidedUndo?: () => void,
  ): void {
    const forget = () => this.unanswered.delete(key);
    // `tap` runs before anyone hears of the answer, so an undo waiting for it can start a change.
    const change = change$.pipe(tap({ complete: forget, error: forget }), share());
    this.unanswered.set(key, change);
    change.subscribe({
      // The service has already undone its change to the list, which alone would not say why.
      error: (error: unknown) => {
        this.errorHandler.handleError(error);
        this.toastService.showFailure(failure, voidedUndo);
      },
    });
  }

  // An undo pressed before the server has answered has nothing to reverse yet: a new save has no id
  // to delete, and a second request could overtake the first.
  private onceAnswered(key: string, reverse: () => void): void {
    const running = this.unanswered.get(key);
    if (!running) {
      reverse();
      return;
    }
    // A change that failed was rolled back, which leaves nothing to reverse.
    running.subscribe({ complete: reverse, error: () => undefined });
  }
}
