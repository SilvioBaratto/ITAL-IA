import { Controller, Get, HttpStatus, UnauthorizedException } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ResponseSchema } from '../serialization/response-schema.decorator';
import {
  AUTH_PROVIDER_UNAVAILABLE_MESSAGE,
  AUTHENTICATION_REQUIRED_MESSAGE,
} from './auth-messages';
import { AuthenticatedUser } from './authenticated-user';
import { toUserInfo, UserInfoDto, UserInfoSchema } from './user-info.dto';

/** Exposes the identity behind the presented token to authenticated callers. */
@ApiTags('Auth')
@ApiBearerAuth()
@Controller('auth')
export class CurrentUserController {
  /**
   * @param user - Identity the global guard attached to the request.
   * @returns The caller's id, email (`null` when the provider released none) and roles.
   * @throws UnauthorizedException when no identity is attached, which only happens if the global
   *   guard is not registered; failing closed beats returning an empty identity.
   * @remarks The guard, not this handler, answers 401 for a bad token, 503 when Supabase Auth is
   *   unreachable and 429 once the rate limit is exhausted.
   */
  @Get('me')
  @ResponseSchema(HttpStatus.OK, UserInfoSchema)
  @ApiOperation({ summary: 'Return the authenticated caller' })
  @ApiUnauthorizedResponse({ description: AUTHENTICATION_REQUIRED_MESSAGE })
  @ApiServiceUnavailableResponse({ description: AUTH_PROVIDER_UNAVAILABLE_MESSAGE })
  @ApiTooManyRequestsResponse({ description: 'Too many requests' })
  currentUser(@CurrentUser() user: AuthenticatedUser | undefined): UserInfoDto {
    if (user === undefined) {
      throw new UnauthorizedException(AUTHENTICATION_REQUIRED_MESSAGE);
    }
    return toUserInfo(user);
  }
}
