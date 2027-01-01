import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { ThemeService } from './services/theme.service';

describe('App', () => {
  const createTheme = vi.fn(() => ({}));
  let app: ComponentFixture<App>;

  const spinner = () => (app.nativeElement as HTMLElement).querySelector('[role="progressbar"]');

  async function goTo(url: string): Promise<void> {
    await TestBed.inject(Router)
      .navigateByUrl(url)
      .catch(() => false);
    await app.whenStable();
  }

  beforeEach(async () => {
    createTheme.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          { path: 'chat', children: [] },
          { path: 'broken', loadComponent: () => Promise.reject(new Error('chunk lost')) },
        ]),
        { provide: ThemeService, useFactory: createTheme },
      ],
    });
    app = TestBed.createComponent(App);
    await app.whenStable();
  });

  it('creates the theme service, which no screen may do on its own', () => {
    expect(createTheme).toHaveBeenCalledTimes(1);
  });

  it('shows a named spinner until the first page is there', async () => {
    expect(spinner()?.getAttribute('aria-label')).toBe('Caricamento in corso');

    await goTo('/chat');

    expect(spinner()).toBeNull();
  });

  it('drops the spinner when the first page cannot be loaded', async () => {
    await goTo('/broken');

    expect(spinner()).toBeNull();
  });
});
