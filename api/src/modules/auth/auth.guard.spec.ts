import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseAuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

const mockAuthService = {
  getUser: jest.fn(),
};

const mockReflector = {
  getAllAndOverride: jest.fn(),
};

const mockUser = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'test@example.com',
  role: 'authenticated',
};

/** Builds a minimal ExecutionContext backed by a fake request/handler/class, as the guard never touches a real HTTP transport. */
function createMockContext(headers: Record<string, string | undefined> = {}): {
  context: ExecutionContext;
  request: { headers: Record<string, string | undefined>; user?: unknown };
} {
  const request: { headers: Record<string, string | undefined>; user?: unknown } = { headers };
  const handler = function sampleHandler() {};
  class SampleClass {}
  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: jest.fn(),
      getNext: jest.fn(),
    }),
    getHandler: () => handler,
    getClass: () => SampleClass,
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('SupabaseAuthGuard', () => {
  let guard: SupabaseAuthGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new SupabaseAuthGuard(
      mockAuthService as unknown as AuthService,
      mockReflector as unknown as Reflector,
    );
  });

  describe('@Public() bypass', () => {
    it('allows the request through without checking for a token', async () => {
      mockReflector.getAllAndOverride.mockReturnValue(true);
      const { context } = createMockContext();

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockAuthService.getUser).not.toHaveBeenCalled();
    });

    it('reads the isPublic flag from the handler and class via the reflector', async () => {
      mockReflector.getAllAndOverride.mockReturnValue(true);
      const { context } = createMockContext();

      await guard.canActivate(context);

      expect(mockReflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
    });
  });

  describe('missing or malformed Authorization header', () => {
    beforeEach(() => {
      mockReflector.getAllAndOverride.mockReturnValue(false);
    });

    it('denies a request with no Authorization header', async () => {
      const { context } = createMockContext({});

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing or invalid authorization header',
      );
      expect(mockAuthService.getUser).not.toHaveBeenCalled();
    });

    it('denies a header missing the "Bearer " prefix', async () => {
      const { context } = createMockContext({ authorization: 'Token abc123' });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
      expect(mockAuthService.getUser).not.toHaveBeenCalled();
    });

    it('denies a bare "Bearer" with no trailing space or token', async () => {
      const { context } = createMockContext({ authorization: 'Bearer' });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
      expect(mockAuthService.getUser).not.toHaveBeenCalled();
    });

    it('denies a "Bearer " prefix followed by only whitespace', async () => {
      const { context } = createMockContext({ authorization: 'Bearer    ' });

      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing or invalid authorization header',
      );
      expect(mockAuthService.getUser).not.toHaveBeenCalled();
    });

    it('accepts the bearer prefix case-insensitively', async () => {
      mockAuthService.getUser.mockResolvedValue(mockUser);
      const { context, request } = createMockContext({ authorization: 'BEARER sometoken' });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockAuthService.getUser).toHaveBeenCalledWith('sometoken');
      expect(request.user).toEqual(mockUser);
    });
  });

  describe('valid token', () => {
    beforeEach(() => {
      mockReflector.getAllAndOverride.mockReturnValue(false);
    });

    it('lets the request through and attaches the resolved user to the request', async () => {
      mockAuthService.getUser.mockResolvedValue(mockUser);
      const { context, request } = createMockContext({ authorization: 'Bearer valid-token' });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockAuthService.getUser).toHaveBeenCalledWith('valid-token');
      expect(request.user).toEqual(mockUser);
    });
  });

  describe('token verification failure', () => {
    beforeEach(() => {
      mockReflector.getAllAndOverride.mockReturnValue(false);
    });

    it('denies access with a generic message when AuthService throws a non-HTTP error', async () => {
      mockAuthService.getUser.mockRejectedValue(new Error('supabase internal detail: pg timeout'));
      const { context, request } = createMockContext({ authorization: 'Bearer valid-token' });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
      await expect(guard.canActivate(context)).rejects.toThrow('Authentication failed');
      expect(request.user).toBeUndefined();
    });

    it('does not leak the underlying verification error message to the caller', async () => {
      mockAuthService.getUser.mockRejectedValue(new Error('supabase internal detail: pg timeout'));
      const { context } = createMockContext({ authorization: 'Bearer valid-token' });

      try {
        await guard.canActivate(context);
        throw new Error('expected canActivate to reject');
      } catch (error) {
        expect(error).toBeInstanceOf(UnauthorizedException);
        expect((error as UnauthorizedException).message).not.toContain('supabase internal detail');
        expect((error as UnauthorizedException).message).not.toContain('pg timeout');
      }
    });

    it('propagates an UnauthorizedException already thrown by AuthService as-is', async () => {
      const serviceError = new UnauthorizedException('Invalid or expired token');
      mockAuthService.getUser.mockRejectedValue(serviceError);
      const { context } = createMockContext({ authorization: 'Bearer valid-token' });

      await expect(guard.canActivate(context)).rejects.toBe(serviceError);
    });

    it('denies access with a generic message when AuthService rejects with a non-Error value', async () => {
      mockAuthService.getUser.mockRejectedValue('not an Error instance');
      const { context } = createMockContext({ authorization: 'Bearer valid-token' });

      await expect(guard.canActivate(context)).rejects.toThrow('Authentication failed');
    });
  });
});
