import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { ActivatedRouteSnapshot, provideRouter, Router, Routes } from '@angular/router';
import { User } from '@supabase/supabase-js';

import { rememberReturnPath } from '../../auth/return-path';
import { AuthService } from '../../services/auth.service';
import { ChatActionsService } from '../../services/chat-actions.service';
import { ToastService } from '../../services/toast.service';
import { LayoutComponent } from './layout';
import { LOAD_APP_AFRESH } from './load-app-afresh';

const notices = () => document.querySelectorAll('.app-toast');

const userWithId = (id: string) => ({ id }) as User;
const signedIn = () => ({ currentUser: signal<User | null>(userWithId('user-1')) });

describe('LayoutComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthService, useFactory: signedIn },
      ],
    });
    // The navigation is left out: the shell's lifecycle is under test.
    TestBed.overrideComponent(LayoutComponent, { set: { template: '', imports: [] } });
  });

  it('closes the open notice, without undoing, when the signed-in shell is destroyed', async () => {
    const shell = TestBed.createComponent(LayoutComponent);
    shell.detectChanges();
    const undo = vi.fn();
    TestBed.inject(ToastService).show('Rimosso dai salvati', undo, 'until-closed');
    await vi.waitFor(() => expect(notices()).toHaveLength(1));

    shell.destroy();

    await vi.waitFor(() => expect(notices()).toHaveLength(0));
    expect(undo).not.toHaveBeenCalled();
  });

  it('drops the unsent chat draft when the signed-in shell is destroyed', () => {
    const shell = TestBed.createComponent(LayoutComponent);
    shell.detectChanges();
    const chatActions = TestBed.inject(ChatActionsService);
    chatActions.draft.set('Dove posso cenare a Udine?');

    shell.destroy();

    expect(chatActions.draft()).toBe('');
  });
});

describe('LayoutComponent and the session', () => {
  const loadAppAfresh = vi.fn();
  let auth: ReturnType<typeof signedIn>;
  let shell: ComponentFixture<LayoutComponent>;

  async function openShell(): Promise<void> {
    shell = TestBed.createComponent(LayoutComponent);
    await shell.whenStable();
  }

  async function signInAs(user: User | null): Promise<void> {
    auth.currentUser.set(user);
    await shell.whenStable();
  }

  beforeEach(async () => {
    loadAppAfresh.mockClear();
    auth = signedIn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          { path: 'login', children: [] },
          { path: 'saved', children: [] },
          { path: 'profile', children: [] },
        ]),
        { provide: AuthService, useValue: auth },
        { provide: LOAD_APP_AFRESH, useValue: loadAppAfresh },
      ],
    });
    TestBed.overrideComponent(LayoutComponent, { set: { template: '', imports: [] } });
    await TestBed.inject(Router).navigateByUrl('/saved');
  });

  // Spies outlive their spec, and every spec file shares one global scope.
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('leaves for the sign-in screen when the session ends elsewhere', async () => {
    await openShell();

    await signInAs(null);

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/login'));
    expect(loadAppAfresh).not.toHaveBeenCalled();
  });

  it('loads the app afresh when another user signs in elsewhere', async () => {
    await openShell();

    await signInAs(userWithId('user-2'));

    expect(loadAppAfresh).toHaveBeenCalledTimes(1);
  });

  it('stays when the same user’s session is renewed', async () => {
    await openShell();

    await signInAs(userWithId('user-1'));

    expect(TestBed.inject(Router).url).toBe('/saved');
    expect(loadAppAfresh).not.toHaveBeenCalled();
  });

  it('reports why the page to return to could not be read', async () => {
    const failure = new DOMException('blocked', 'SecurityError');
    const report = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw failure;
    });

    await openShell();

    expect(report).toHaveBeenCalledWith(failure);
  });

  it('opens the page remembered before sign-in, once', async () => {
    rememberReturnPath('/profile', vi.fn());

    await openShell();

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/profile'));

    await TestBed.inject(Router).navigateByUrl('/saved');
    shell.destroy();
    await openShell();

    expect(TestBed.inject(Router).url).toBe('/saved');
  });
});

// A title that follows the query, so that an announcement made for it would be seen.
const titleOfQuery = (route: ActivatedRouteSnapshot) => route.queryParams['category'] ?? 'Regione';

const NAVIGATION_ROUTES: Routes = [
  {
    path: 'italiapedia/:regionId',
    title: titleOfQuery,
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    children: [],
  },
  { path: 'saved', title: 'Salvati', children: [] },
];

// A control that can hold the focus, the announcement, and the main content the shell moves to.
const FOCUS_TEMPLATE = `
  <button type="button">chip</button>
  <p>{{ routeAnnouncement() }}</p>
  <main #mainContent tabindex="-1" [attr.aria-label]="currentPageTitle()"></main>
`;

describe('LayoutComponent on a navigation', () => {
  const REGION = '/italiapedia/veneto';
  let shell: ComponentFixture<LayoutComponent>;

  const element = (selector: string) =>
    (shell.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
  const page = () => element('main');
  const control = () => element('button');
  const announcement = () => element('p').textContent;

  async function goTo(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await shell.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter(NAVIGATION_ROUTES),
        { provide: AuthService, useFactory: signedIn },
      ],
    });
    TestBed.overrideComponent(LayoutComponent, {
      set: { template: FOCUS_TEMPLATE, imports: [] },
    });
    // The shell is created by the first navigation, which has ended before it can listen.
    await TestBed.inject(Router).navigateByUrl(REGION);
    shell = TestBed.createComponent(LayoutComponent);
    await shell.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(page()));
    control().focus();
  });

  it('has named the main content for the new page when it moves the focus there', async () => {
    const namesHeard: (string | null)[] = [];
    page().addEventListener('focus', () => namesHeard.push(page().getAttribute('aria-label')));

    await goTo('/saved');

    expect(namesHeard).toEqual(['Salvati']);
  });

  it('moves to a page that scrolls itself, so that the keys scroll it', async () => {
    const scrollingPage = page().appendChild(document.createElement('div'));
    scrollingPage.className = 'scroll-pane';
    scrollingPage.tabIndex = -1;

    await goTo('/saved');

    expect(document.activeElement).toBe(scrollingPage);
  });

  it('moves to the content of another page that has the same title', async () => {
    await goTo('/italiapedia/toscana');

    expect(document.activeElement).toBe(page());
  });

  it('announces the page of the first load and moves to it', () => {
    expect(announcement()).toBe('Pagina: Regione');
  });

  it('leaves the focus and the announcement alone when only the query or fragment changes', async () => {
    await goTo(`${REGION}?category=Museo`);
    await goTo(`${REGION}?category=Museo#elenco`);
    await goTo(REGION);
    await goTo(`${REGION}?category=Parco`);

    expect(document.activeElement).toBe(control());
    expect(announcement()).toBe('Pagina: Regione');
  });

  for (const url of ['/saved', '/italiapedia/toscana?category=Museo']) {
    it(`announces the page and moves to it on going to ${url}`, async () => {
      await goTo(url);

      expect(document.activeElement).toBe(page());
      expect(announcement()).toBe(url === '/saved' ? 'Pagina: Salvati' : 'Pagina: Museo');
    });
  }
});
