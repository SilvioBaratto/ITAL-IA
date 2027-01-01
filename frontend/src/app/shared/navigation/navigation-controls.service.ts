import { computed, ErrorHandler, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { ChatActionsService } from '../../services/chat-actions.service';
import { GeolocationService } from '../../services/geolocation.service';
import { RegionService } from '../../services/region.service';
import { ThemePreference, ThemeService } from '../../services/theme.service';
import { ToastService } from '../../services/toast.service';
import { icons } from '../icons';
import { WindowSizeClassService } from '../layout/window-size-class.service';
import { RegionPickerService } from '../region-picker/region-picker.service';

const MAX_INITIALS = 2;

/** The theme choices, in the order the menu offers them. */
export const THEME_CHOICES: readonly { preference: ThemePreference; label: string }[] = [
  { preference: 'system', label: 'Come il sistema' },
  { preference: 'light', label: 'Chiaro' },
  { preference: 'dark', label: 'Scuro' },
];

/** How the location button reads at this moment. */
export interface LocationControl {
  /** The visible text where there is room for it. */
  label: string;
  /** What the button is called; it starts with the visible text and says what pressing it does. */
  accessibleName: string;
  hasPosition: boolean;
  loading: boolean;
}

/** The actions and labels that the top bar, the rail and the sidebar have in common. */
@Injectable({ providedIn: 'root' })
export class NavigationControlsService {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly chatActions = inject(ChatActionsService);
  private readonly geolocation = inject(GeolocationService);
  private readonly regionService = inject(RegionService);
  private readonly regionPicker = inject(RegionPickerService);
  private readonly themeService = inject(ThemeService);
  private readonly toastService = inject(ToastService);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly windowSizeClass = inject(WindowSizeClassService).current;

  readonly regionName = computed(() => this.regionService.selectedRegion().name);
  /** Accessible name of the region button; it starts with the text that the button shows. */
  readonly regionButtonLabel = computed(() => `${this.regionName()}, cambia regione`);

  /** Icon of the theme control: a moon or a sun for the look on screen. */
  readonly themeIcon = computed(() => (this.themeService.isDark() ? icons.moon : icons.sun));
  readonly themePreference = computed(() => this.themeService.theme());
  /** Names the current choice on the control that opens the theme menu. */
  readonly themeLabel = computed(() => {
    const choice = THEME_CHOICES.find(({ preference }) => preference === this.themePreference())!;
    return `Tema: ${choice.label.toLowerCase()}`;
  });

  /** `null` when the browser has no location to offer, or the user has refused it. */
  readonly location = computed<LocationControl | null>(() => {
    if (!this.geolocation.isAvailable() || this.geolocation.isDenied()) return null;
    const label = this.geolocation.displayLocation() ?? 'Usa la mia posizione';
    const hasPosition = this.geolocation.hasPosition();
    return {
      label,
      accessibleName: hasPosition ? `${label}, aggiorna la posizione` : label,
      hasPosition,
      loading: this.geolocation.loading(),
    };
  });

  /** One or two letters standing for the signed-in user, or `?` when there is nothing to use. */
  readonly userInitials = computed(() => {
    const user = this.authService.currentUser();
    const metadata = user?.user_metadata as Record<string, unknown> | undefined;
    const name = (metadata?.['full_name'] ?? metadata?.['name']) as string | undefined;
    const words = (name || user?.email || '').split(/[\s@.]+/).filter(Boolean);
    return (
      words
        .slice(0, MAX_INITIALS)
        .map((word) => word[0])
        .join('')
        .toUpperCase() || '?'
    );
  });

  /** Opens the chat with an empty conversation, from any page. */
  newChat(): void {
    this.chatActions.requestNewChat();
    this.router.navigate(['/']);
  }

  /** Shows the region picker. */
  chooseRegion(): void {
    this.regionPicker.open();
  }

  /**
   * Applies a theme choice and remembers it.
   *
   * @param preference - the choice; `system` follows the OS
   */
  setTheme(preference: ThemePreference): void {
    this.themeService.setTheme(preference);
  }

  /**
   * Asks the browser for the current position, and says in a notice when it cannot be had. Does
   * nothing while a request is under way. Never rejects.
   */
  async locate(): Promise<void> {
    if (this.geolocation.loading()) return;
    try {
      await this.geolocation.getCurrentPosition();
    } catch (error) {
      this.errorHandler.handleError(error);
      this.toastService.showFailure(
        this.geolocation.isDenied()
          ? 'Posizione non consentita: attivala dal browser'
          : 'Posizione non disponibile: riprova',
      );
      return;
    }
    // A phone shows the position only in the account menu, which the tap has just closed.
    if (this.windowSizeClass() === 'compact') this.toastService.confirm('Posizione aggiornata');
  }

  /** Ends the session and leaves for the login page, also when it rejects with the logout error. */
  async signOut(): Promise<void> {
    // Awaited: the guest guard sends a still signed-in visitor straight back to the chat.
    try {
      await this.authService.logout();
    } finally {
      this.router.navigate(['/login'], { replaceUrl: true });
    }
  }
}
