import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of, Subject, throwError } from 'rxjs';

import { AccountService } from '../../services/account.service';
import { AuthService } from '../../services/auth.service';
import { SavedItemsService } from '../../services/saved-items.service';
import { NavigationControlsService } from '../../shared/navigation/navigation-controls.service';
import { ProfilePageComponent } from './profile';

const SERVER_ERROR = 500;

/**
 * The profile page over the given deletion, with a user who answers every question as `answer`
 * does: by default they confirm at once.
 */
function renderProfile(
  deletion: Observable<void>,
  answer: Observable<boolean> = of(true),
  providers: string[] = [],
) {
  const open = vi.fn(() => ({ afterClosed: () => answer }));
  const deleteAccount = vi.fn(() => deletion);
  const signOut = vi.fn(() => Promise.resolve());
  const handleError = vi.fn();
  const savedItems = {
    total: signal(3),
    loaded: signal(true),
    error: signal(false),
    reload: vi.fn(),
  };
  const user = { app_metadata: { providers } };
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: AccountService, useValue: { deleteAccount } },
      { provide: AuthService, useValue: { currentUser: signal(user) } },
      { provide: SavedItemsService, useValue: savedItems },
      { provide: NavigationControlsService, useValue: { signOut } },
      { provide: MatDialog, useValue: { open } },
      { provide: ErrorHandler, useValue: { handleError } },
    ],
  });
  const fixture = TestBed.createComponent(ProfilePageComponent);
  fixture.detectChanges();

  const find = <Found extends Element>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<Found>(selector);
  const deleteButton = () => find<HTMLButtonElement>('.delete-button')!;
  const alert = () => find('[role="alert"]');
  const text = (selector: string) => find(selector)?.textContent?.trim();
  const pressDelete = () => {
    deleteButton().click();
    fixture.detectChanges();
  };

  return {
    fixture,
    open,
    deleteAccount,
    signOut,
    handleError,
    savedItems,
    deleteButton,
    alert,
    text,
    pressDelete,
  };
}

describe('ProfilePageComponent', () => {
  it.each([
    ['the number of places once they are known', true, false, '3'],
    ['that it is counting while they load', false, false, '…'],
    ['that it cannot say when loading them failed', false, true, 'Non disponibile'],
  ])('shows %s', (_, loaded, failed, shown) => {
    const { fixture, savedItems, text } = renderProfile(new Subject<void>());
    savedItems.loaded.set(loaded);
    savedItems.error.set(failed);

    fixture.detectChanges();

    expect(text('.activity-count')).toBe(shown);
  });

  it.each([
    [['google'], 'Google'],
    [['email', 'google'], 'Google'],
    [['email'], 'Email'],
    [[], 'Email'],
  ])('names the access of an account with providers %j as %s', (providers, access) => {
    const { text } = renderProfile(new Subject<void>(), of(true), providers);

    expect(text('.provider-badge')).toBe(access);
  });

  it('asks for no second confirmation while a deletion is in progress', () => {
    const { open, deleteAccount, pressDelete } = renderProfile(new Subject<void>());
    pressDelete();

    pressDelete();

    expect(open).toHaveBeenCalledTimes(1);
    expect(deleteAccount).toHaveBeenCalledTimes(1);
  });

  it('asks only once while the question is still unanswered', () => {
    const answer = new Subject<boolean>();
    const { open, deleteAccount, pressDelete } = renderProfile(new Subject<void>(), answer);
    pressDelete();

    pressDelete();

    expect(open).toHaveBeenCalledTimes(1);
    answer.next(true);
    expect(deleteAccount).toHaveBeenCalledTimes(1);
  });

  it('asks again after the question was turned down', () => {
    const { open, deleteAccount, pressDelete } = renderProfile(new Subject<void>(), of(false));
    pressDelete();

    pressDelete();

    expect(open).toHaveBeenCalledTimes(2);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('says that a deletion failed and lets it be tried again', async () => {
    const refusal = new HttpErrorResponse({ status: SERVER_ERROR });
    const page = renderProfile(throwError(() => refusal));

    page.pressDelete();

    await vi.waitFor(() => {
      page.fixture.detectChanges();
      expect(page.alert()?.textContent?.trim()).toBe("Impossibile eliminare l'account");
    });
    expect(page.deleteButton().getAttribute('aria-disabled')).toBeNull();
    expect(page.handleError).toHaveBeenCalledWith(refusal);
    expect(page.signOut).not.toHaveBeenCalled();
    // The server may have deleted the saved places before it failed.
    expect(page.savedItems.reload).toHaveBeenCalledOnce();

    page.pressDelete();
    expect(page.open).toHaveBeenCalledTimes(2);
  });
});
