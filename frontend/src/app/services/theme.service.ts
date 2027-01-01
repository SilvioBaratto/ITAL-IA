import {
  Injectable,
  signal,
  computed,
  effect,
  PLATFORM_ID,
  inject,
  ErrorHandler,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Meta } from '@angular/platform-browser';

export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'italia-theme';

// The brand colour of each look, which the browser paints its own bar in. The values are those of
// `--app-brand`, repeated in the pre-paint script of `index.html`.
const BROWSER_BAR_COLOURS = { light: '#c45d3e', dark: '#d4735a' };

// Has to match the duration of the `html.theme-transitioning` rule in `styles/_base.scss`: removing
// the class sooner would cut the colour fade short.
const THEME_TRANSITION_MS = 150;

function readStoredPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // localStorage unavailable (SSR, private mode)
  }
  return 'system';
}

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly meta = inject(Meta);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly osDark = signal(
    this.isBrowser ? window.matchMedia('(prefers-color-scheme: dark)').matches : false,
  );

  readonly theme = signal<ThemePreference>(this.isBrowser ? readStoredPreference() : 'system');

  readonly isDark = computed(() => {
    const preference = this.theme();
    if (preference === 'dark') return true;
    if (preference === 'light') return false;
    return this.osDark();
  });

  constructor() {
    effect(() => {
      this.applyTheme(this.isDark());
    });

    if (this.isBrowser) {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaQuery.addEventListener('change', (e) => {
        this.osDark.set(e.matches);
      });
    }
  }

  /**
   * Applies a theme choice and remembers it.
   *
   * @param preference - `light` or `dark` holds that look whatever the OS does; `system` follows
   *   the OS
   */
  setTheme(preference: ThemePreference): void {
    if (this.isBrowser) {
      const html = document.documentElement;
      html.classList.add('theme-transitioning');
      setTimeout(() => html.classList.remove('theme-transitioning'), THEME_TRANSITION_MS);
      try {
        localStorage.setItem(STORAGE_KEY, preference);
      } catch (error) {
        // Storage blocked or full: the choice holds for this visit only.
        this.errorHandler.handleError(error);
      }
    }

    this.theme.set(preference);
  }

  private applyTheme(dark: boolean): void {
    if (!this.isBrowser) return;
    if (dark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    this.meta.updateTag({
      name: 'theme-color',
      content: dark ? BROWSER_BAR_COLOURS.dark : BROWSER_BAR_COLOURS.light,
    });
  }
}
