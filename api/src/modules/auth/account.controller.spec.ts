import { InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import { AccountController } from './account.controller';
import { ACCOUNT_DELETED_MESSAGE, ACCOUNT_DELETION_FAILED_MESSAGE } from './account.constants';
import type { AccountService } from './account.service';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';

const USER: AuthenticatedUser = { id: 'user-1', roles: ['authenticated'] };

function buildController(deleteAccount: jest.Mock): AccountController {
  return new AccountController({ deleteAccount } as unknown as AccountService);
}

/** Validates src/modules/auth/account.controller.ts AccountController. */
describe('AccountController.deleteAccount', () => {
  it('when deletion succeeds, then the success message is returned and the service is called with the user id', async () => {
    const deleteAccount = jest.fn().mockResolvedValue(undefined);
    const controller = buildController(deleteAccount);

    await expect(controller.deleteAccount(USER)).resolves.toEqual({
      message: ACCOUNT_DELETED_MESSAGE,
    });

    expect(deleteAccount).toHaveBeenCalledWith(USER.id);
  });

  it('when the service rejects, then the caller sees a generic 500', async () => {
    const deleteAccount = jest.fn().mockRejectedValue(new Error('boom'));
    const controller = buildController(deleteAccount);

    await expect(controller.deleteAccount(USER)).rejects.toEqual(
      new InternalServerErrorException(ACCOUNT_DELETION_FAILED_MESSAGE),
    );
  });

  it('when no user is attached, then the request is refused with 401 and the service is never called', async () => {
    const deleteAccount = jest.fn();
    const controller = buildController(deleteAccount);

    await expect(controller.deleteAccount(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(deleteAccount).not.toHaveBeenCalled();
  });
});
