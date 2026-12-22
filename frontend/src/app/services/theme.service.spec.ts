import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID, provideZonelessChangeDetection } from '@angular/core';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  let changeHandler: ((e: Partial<MediaQueryListEvent>) => void) | null = null;

  function setup(options: { prefersDark?: boolean; storedTheme?: string | null } = {}): ThemeService {
    const { prefersDark = false, storedTheme = null } = options;
    changeHandler = null;

    const mockMQL = {
      matches: prefersDark,
      addEventListener: vi.fn((_: string, fn: (e: Partial<MediaQueryListEvent>) => void) => {
        changeHandler = fn;
      }),
      removeEventListener: vi.fn(),
    };

    // jsdom has no matchMedia to spy on.
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mockMQL as unknown as MediaQueryList));
    // jsdom stores a property defined on a Storage instance as an item, so spy on the prototype.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key: string) =>
      key === 'italia-theme' ? storedTheme : null,
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });

    return TestBed.inject(ThemeService);
  }

  // Spies and stubs outlive their spec, and every spec file shares one global scope.
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.classList.remove('dark', 'theme-transitioning');
  });

  it('defaults to system when no preference is stored', () => {
    const service = setup();
    expect(service.theme()).toBe('system');
  });

  it('isDark is false when theme=system and OS is not dark', () => {
    const service = setup({ prefersDark: false });
    expect(service.isDark()).toBe(false);
  });

  it('isDark is true when theme=system and OS prefers dark', () => {
    const service = setup({ prefersDark: true });
    expect(service.isDark()).toBe(true);
  });

  it('restores stored dark preference', () => {
    const service = setup({ storedTheme: 'dark' });
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);
  });

  it('restores stored light preference and ignores OS dark mode', () => {
    const service = setup({ prefersDark: true, storedTheme: 'light' });
    expect(service.theme()).toBe('light');
    expect(service.isDark()).toBe(false);
  });

  it('falls back to system for an invalid stored value', () => {
    const service = setup({ storedTheme: 'invalid' });
    expect(service.theme()).toBe('system');
  });

  for (const { os, prefersDark, override } of [
    { os: 'light', prefersDark: false, override: 'dark' },
    { os: 'dark', prefersDark: true, override: 'light' },
  ] as const) {
    it(`toggleTheme flips the look on each press and then follows the ${os} OS again`, () => {
      const service = setup({ prefersDark });

      service.toggleTheme();
      expect(service.theme()).toBe(override);
      expect(service.isDark()).toBe(!prefersDark);

      service.toggleTheme();
      expect(service.theme()).toBe('system');
      expect(service.isDark()).toBe(prefersDark);
    });

    it(`toggleTheme flips the look of a stored preference that matches a ${os} OS`, () => {
      const service = setup({ prefersDark, storedTheme: os });

      service.toggleTheme();

      expect(service.theme()).toBe(override);
      expect(service.isDark()).toBe(!prefersDark);
    });
  }

  it('toggleTheme persists each new value to localStorage', () => {
    const service = setup();

    service.toggleTheme();
    expect(localStorage.setItem).toHaveBeenLastCalledWith('italia-theme', 'dark');

    service.toggleTheme();
    expect(localStorage.setItem).toHaveBeenLastCalledWith('italia-theme', 'system');
  });

  it('toggleTheme adds theme-transitioning class and removes it after 150ms', () => {
    vi.useFakeTimers();
    try {
      const service = setup();
      service.toggleTheme();
      expect(document.documentElement.classList.contains('theme-transitioning')).toBe(true);
      vi.advanceTimersByTime(150);
      expect(document.documentElement.classList.contains('theme-transitioning')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('effect adds dark class to documentElement when isDark is true', () => {
    setup({ storedTheme: 'dark' });
    TestBed.tick();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('effect removes dark class from documentElement when isDark is false', () => {
    document.documentElement.classList.add('dark'); // pre-existing class
    setup({ storedTheme: 'light' });
    TestBed.tick();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('OS media query change updates isDark when theme is system', () => {
    const service = setup({ prefersDark: false });
    expect(service.isDark()).toBe(false);
    changeHandler?.({ matches: true } as Partial<MediaQueryListEvent>);
    expect(service.isDark()).toBe(true);
  });

  it('OS media query change has no effect when theme is explicitly set to light', () => {
    const service = setup({ prefersDark: false, storedTheme: 'light' });
    changeHandler?.({ matches: true } as Partial<MediaQueryListEvent>);
    expect(service.isDark()).toBe(false); // light override wins
  });
});
