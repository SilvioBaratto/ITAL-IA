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
function renderProfile(deletion: Observable<void>, answer: Observable<boolean> = of(true)) {
  const open = vi.fn(() => ({ afterClosed: () => answer }));
  const deleteAccount = vi.fn(() => deletion);
  const signOut = vi.fn(() => Promise.resolve());
  const handleError = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: AccountService, useValue: { deleteAccount } },
      { provide: AuthService, useValue: { currentUser: signal(null) } },
      { provide: SavedItemsService, useValue: { total: signal(0) } },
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
  const pressDelete = () => {
    deleteButton().click();
    fixture.detectChanges();
  };

  return { fixture, open, deleteAccount, signOut, handleError, deleteButton, alert, pressDelete };
}

describe('ProfilePageComponent', () => {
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

    page.pressDelete();
    expect(page.open).toHaveBeenCalledTimes(2);
  });
});
