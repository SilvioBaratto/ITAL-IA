import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest, AuthenticatedUser } from '../auth/authenticated-user';

/**
 * Injects the identity that `AccessTokenGuard` attached to the request.
 *
 * Resolves to `undefined` on public routes, so handlers must accept an absent user.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser | undefined =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
