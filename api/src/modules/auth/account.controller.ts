import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiInternalServerErrorResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  AUTH_PROVIDER_UNAVAILABLE_MESSAGE,
  AUTHENTICATION_REQUIRED_MESSAGE,
} from '../../common/auth/auth-messages';
import { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ResponseSchema } from '../../common/serialization/response-schema.decorator';
import { ACCOUNT_DELETED_MESSAGE, ACCOUNT_DELETION_FAILED_MESSAGE } from './account.constants';
import { AccountService } from './account.service';
import { DeleteAccountResponseDto, DeleteAccountResponseSchema } from './dto/account.dto';

/** Lets an authenticated caller permanently delete their own account and its data. */
@ApiTags('Auth')
@ApiBearerAuth()
@Controller('auth')
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  /**
   * Deletes the caller's account and everything the API stores for it.
   *
   * @throws UnauthorizedException when no identity is attached, which only happens if the global
   *   guard is not registered.
   * @throws InternalServerErrorException when any deletion step fails; the service logs the cause.
   */
  @Delete('account')
  @HttpCode(HttpStatus.OK)
  @ResponseSchema(HttpStatus.OK, DeleteAccountResponseSchema)
  @ApiOperation({ summary: 'Delete the authenticated user account and all associated data' })
  @ApiUnauthorizedResponse({ description: AUTHENTICATION_REQUIRED_MESSAGE })
  @ApiServiceUnavailableResponse({ description: AUTH_PROVIDER_UNAVAILABLE_MESSAGE })
  @ApiInternalServerErrorResponse({ description: ACCOUNT_DELETION_FAILED_MESSAGE })
  async deleteAccount(
    @CurrentUser() user: AuthenticatedUser | undefined,
  ): Promise<DeleteAccountResponseDto> {
    if (user === undefined) {
      throw new UnauthorizedException(AUTHENTICATION_REQUIRED_MESSAGE);
    }
    try {
      await this.accountService.deleteAccount(user.id);
    } catch {
      // The service already logged the cause; attaching it here would log it a second time
      // through the exception filter.
      throw new InternalServerErrorException(ACCOUNT_DELETION_FAILED_MESSAGE);
    }
    return { message: ACCOUNT_DELETED_MESSAGE };
  }
}
