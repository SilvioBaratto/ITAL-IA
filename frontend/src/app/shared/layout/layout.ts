import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  ErrorHandler,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { MatSidenav, MatSidenavContainer, MatSidenavContent } from '@angular/material/sidenav';
import {
  Navigation,
  NavigationEnd,
  Router,
  RouterOutlet,
  TitleStrategy,
  UrlTree,
} from '@angular/router';
import { filter } from 'rxjs';

import { takeReturnPath } from '../../auth/return-path';
import { AuthService } from '../../services/auth.service';
import { ChatActionsService } from '../../services/chat-actions.service';
import { ToastService } from '../../services/toast.service';
import { NavBarComponent } from '../navigation/nav-bar';
import { NavRailComponent } from '../navigation/nav-rail';
import { TopBarComponent } from '../navigation/top-bar';
import { SidebarComponent } from '../sidebar/sidebar';
import { contentFocusTarget, MAIN_CONTENT_ID } from './content-focus-target';
import { LOAD_APP_AFRESH } from './load-app-afresh';
import { WindowSizeClassService } from './window-size-class.service';

/** The form the navigation takes: bottom bar on phones, then rail, then sidebar. */
type NavigationForm = 'bar' | 'rail' | 'sidebar';

// On the first load `NavigationEnd` has usually fired before the shell could subscribe to it.
const FIRST_ANNOUNCEMENT_DELAY_MS = 150;

const pathOf = (url: UrlTree) => url.toString().split(/[?#]/)[0];

// A new query or fragment is the same page in another state, where the reader stays put.
function opensAnotherPage(navigation: Navigation | null): boolean {
  const from = navigation?.previousNavigation?.finalUrl;
  const to = navigation?.finalUrl;
  return !from || !to || pathOf(from) !== pathOf(to);
}

/** The signed-in shell: the navigation that suits the window around the current page. */
@Component({
  selector: 'app-layout',
  imports: [
    CdkScrollable,
    MatSidenav,
    MatSidenavContainer,
    MatSidenavContent,
    RouterOutlet,
    NavBarComponent,
    NavRailComponent,
    SidebarComponent,
    TopBarComponent,
  ],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LayoutComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly titleStrategy = inject(TitleStrategy);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly authService = inject(AuthService);
  private readonly loadAppAfresh = inject(LOAD_APP_AFRESH);
  // The shell, and the root services it fills, hold this user's data.
  private readonly ownerId = this.authService.currentUser()?.id;
  private readonly toastService = inject(ToastService);
  private readonly chatActions = inject(ChatActionsService);
  private readonly windowSizeClass = inject(WindowSizeClassService).current;
  private readonly mainContent = viewChild<ElementRef<HTMLElement>>('mainContent');

  protected readonly mainContentId = MAIN_CONTENT_ID;
  protected readonly routeAnnouncement = signal('');
  protected readonly currentPageTitle = signal('');

  protected readonly navigation = computed<NavigationForm>(() => {
    const sizeClass = this.windowSizeClass();
    if (sizeClass === 'compact') return 'bar';
    return sizeClass === 'medium' ? 'rail' : 'sidebar';
  });

  constructor() {
    // The guard ran on the way in only: the session can end or change in another tab.
    effect(() => {
      const signedInId = this.authService.currentUser()?.id;
      untracked(() => this.leaveUnlessStillOwner(signedInId));
    });
  }

  ngOnInit(): void {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        filter(() => opensAnotherPage(this.router.currentNavigation())),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.handleRouteChange());

    this.later(() => this.handleRouteChange(), FIRST_ANNOUNCEMENT_DELAY_MS);
    this.openReturnPath();
  }

  ngOnDestroy(): void {
    // The snack bar is an overlay and would outlive the session, still offering its undo.
    this.toastService.dismiss();
    // The draft lives in a root service, where the next account to use this tab would find it.
    this.chatActions.draft.set('');
  }

  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.focusMainContent();
  }

  private handleRouteChange(): void {
    // Built from the router state: the document title is only written after `NavigationEnd`.
    const title = this.titleStrategy.buildTitle(this.router.routerState.snapshot) ?? '';
    this.routeAnnouncement.set(`Pagina: ${title}`);
    this.currentPageTitle.set(title);
    // Focus reads out the name of `<main>`, which this page has once it is rendered.
    afterNextRender(() => this.focusMainContent(), { injector: this.injector });
  }

  private leaveUnlessStillOwner(signedInId: string | undefined): void {
    if (signedInId === undefined) void this.router.navigate(['/login'], { replaceUrl: true });
    else if (signedInId !== this.ownerId) this.loadAppAfresh();
  }

  private openReturnPath(): void {
    const returnPath = takeReturnPath((error) => this.errorHandler.handleError(error));
    if (returnPath) void this.router.navigateByUrl(returnPath, { replaceUrl: true });
  }

  private later(task: () => void, delayMs: number): void {
    const timer = setTimeout(task, delayMs);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  private focusMainContent(): void {
    const main = this.mainContent()?.nativeElement;
    if (main) contentFocusTarget(main).focus();
  }
}
