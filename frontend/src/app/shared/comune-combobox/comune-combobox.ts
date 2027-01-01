import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  MatAutocomplete,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
} from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import { MatFormField, MatLabel, MatPrefix, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { LucideDynamicIcon } from '@lucide/angular';

import { Comune } from '../../models/comune.model';
import { icons } from '../icons';
import { searchComuni } from './comune-search';

// The field can be narrower than the names it offers; this still fits a 360px screen beside it.
const PANEL_WIDTH = '18rem';

/**
 * A search field for one comune of a region. Typing narrows the list, which can also be browsed
 * whole. `selectedChange` asks for the comune filter to change; the field then shows whatever
 * `selected` says.
 */
@Component({
  selector: 'app-comune-combobox',
  imports: [
    ReactiveFormsModule,
    LucideDynamicIcon,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatFormField,
    MatIconButton,
    MatInput,
    MatLabel,
    MatOption,
    MatPrefix,
    MatSuffix,
  ],
  templateUrl: './comune-combobox.html',
  styleUrl: './comune-combobox.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComuneComboboxComponent {
  protected readonly icons = icons;
  protected readonly panelWidth = PANEL_WIDTH;

  /** The comuni offered. */
  readonly comuni = input.required<Comune[]>();
  /** Whether the comuni are still on their way, which a search then says. */
  readonly loading = input(false);
  /** Whether the comuni could not be loaded, which a search then says. */
  readonly failed = input(false);
  /** The comune the filter is on, shown in the field. */
  readonly selected = input<Comune | null>(null);
  /** A comune of another region that the user is in, offered as a way to that region. */
  readonly crossRegionHint = input<Comune | null>(null);

  /** The comune picked, or `null` when the filter is cleared. */
  readonly selectedChange = output<Comune | null>();
  /** The hint was picked. */
  readonly crossRegionNavigate = output<Comune>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly panelTrigger = viewChild.required(MatAutocompleteTrigger);
  private readonly changeDetector = inject(ChangeDetectorRef);

  // Tells a pick made with the pointer from one made with the keyboard: a press on an option
  // raises it, and the next focus of the field lowers it.
  protected pointedAt = false;

  // Text while the user is searching, the comune itself once one is shown.
  protected readonly search = new FormControl<Comune | string>('', { nonNullable: true });
  private readonly shown = toSignal(this.search.valueChanges, { initialValue: this.search.value });
  protected readonly query = computed(() => {
    const shown = this.shown();
    return typeof shown === 'string' ? shown : '';
  });
  protected readonly results = computed(() => searchComuni(this.comuni(), this.query()));
  protected readonly nothingToOffer = computed(() => {
    if (this.loading()) return 'Caricamento dei comuni…';
    return this.failed() ? 'Elenco dei comuni non disponibile' : 'Nessun comune trovato';
  });

  constructor() {
    effect(() => {
      const selected = this.selected();
      untracked(() => {
        // Half-typed text is the user's, and outlives a filter applied while they type.
        if (this.isTyping()) return;
        this.show(selected);
      });
    });
  }

  protected readonly nameOf = (value: Comune | string | null): string =>
    typeof value === 'string' ? value : (value?.name ?? '');

  protected pick({ option }: MatAutocompleteSelectedEvent): void {
    const comune = option.value as Comune;
    if (comune === this.crossRegionHint()) {
      this.show(this.selected());
      this.crossRegionNavigate.emit(comune);
    } else {
      this.selectedChange.emit(comune);
    }
    // Leaving the field closes a phone's keyboard; whoever picked with the keyboard stays on it.
    if (!this.pointedAt) return;
    // The trigger focuses the field again right after this, so the blur has to come after that.
    queueMicrotask(() => this.field()?.nativeElement.blur());
  }

  protected clear(event: MouseEvent): void {
    // The form field would take a click on its suffix for one on itself and open the list again.
    event.stopPropagation();
    // Closed first: closing restores what the field shows, which emptying it has to outlast.
    this.panelTrigger().closePanel();
    this.search.setValue('');
    // A click made with the keyboard. The button is about to go, and the focus with it.
    if (event.detail === 0) this.focusFieldWithoutList();
    this.selectedChange.emit(null);
  }

  // Typed text that was never picked filters nothing, so the field must not go on showing it.
  protected restoreTyped(): void {
    if (typeof this.search.value !== 'string') return;
    this.show(this.selected());
    // At once: Tab closes the list before it moves, and would stop on a button about to go.
    this.changeDetector.detectChanges();
  }

  private focusFieldWithoutList(): void {
    this.field()?.nativeElement.focus();
    this.panelTrigger().closePanel();
  }

  protected discardTyping(): void {
    this.show(this.selected());
    this.field()?.nativeElement.blur();
  }

  protected restoreSelection(): void {
    if (this.search.value === '') this.show(this.selected());
  }

  private show(comune: Comune | null): void {
    this.search.setValue(comune ?? '');
  }

  private isTyping(): boolean {
    const focused = document.activeElement === this.field()?.nativeElement;
    return focused && this.query() !== '';
  }
}
