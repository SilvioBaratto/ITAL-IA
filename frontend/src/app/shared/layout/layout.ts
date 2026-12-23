import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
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

import { ChatActionsService } from '../../services/chat-actions.service';
import { ToastService } from '../../services/toast.service';
import { NavBarComponent } from '../navigation/nav-bar';
import { NavRailComponent } from '../navigation/nav-rail';
import { TopBarComponent } from '../navigation/top-bar';
import { SidebarComponent } from '../sidebar/sidebar';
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
  private readonly toastService = inject(ToastService);
  private readonly chatActions = inject(ChatActionsService);
  private readonly windowSizeClass = inject(WindowSizeClassService).current;
  private readonly mainContent = viewChild<ElementRef<HTMLElement>>('mainContent');

  protected readonly routeAnnouncement = signal('');
  protected readonly currentPageTitle = signal('');

  protected readonly navigation = computed<NavigationForm>(() => {
    const sizeClass = this.windowSizeClass();
    if (sizeClass === 'compact') return 'bar';
    return sizeClass === 'medium' ? 'rail' : 'sidebar';
  });

  ngOnInit(): void {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        filter(() => opensAnotherPage(this.router.currentNavigation())),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.handleRouteChange());

    setTimeout(() => this.handleRouteChange(), FIRST_ANNOUNCEMENT_DELAY_MS);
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
    this.focusMainContent();
  }

  private focusMainContent(): void {
    this.mainContent()?.nativeElement.focus();
  }
}
