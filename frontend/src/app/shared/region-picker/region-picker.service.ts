import { inject, Injectable } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';

import { WindowSizeClassService } from '../layout/window-size-class.service';
import { REGION_PICKER_TITLE, RegionPickerComponent } from './region-picker';

const DIALOG_WIDTH = '420px';
const DIALOG_MAX_HEIGHT = '80dvh';

/** Opens the region picker on the surface that suits the window. */
@Injectable({ providedIn: 'root' })
export class RegionPickerService {
  private readonly windowSizeClass = inject(WindowSizeClassService);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly dialog = inject(MatDialog);

  /**
   * Shows the region picker as a bottom sheet in a compact window and as a dialog otherwise. The
   * surface is chosen on opening and stays the same if the window is then resized.
   */
  open(): void {
    if (this.windowSizeClass.current() === 'compact') {
      this.bottomSheet.open(RegionPickerComponent, {
        ariaLabel: REGION_PICKER_TITLE,
        panelClass: 'region-picker-sheet',
      });
      return;
    }
    this.dialog.open(RegionPickerComponent, {
      ariaLabel: REGION_PICKER_TITLE,
      width: DIALOG_WIDTH,
      maxHeight: DIALOG_MAX_HEIGHT,
    });
  }
}
