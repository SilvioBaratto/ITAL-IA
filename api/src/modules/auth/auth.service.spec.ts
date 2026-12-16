import { Test, TestingModule } from '@nestjs/testing';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(),
}));

const mockCreateClient = createClient as jest.Mock;

const mockPrisma = {
  savedItem: {
    deleteMany: jest.fn(),
  },
};

const configValues: Record<string, string> = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'public-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};

const mockConfigService = {
  getOrThrow: jest.fn((key: string) => configValues[key]),
};

describe('AuthService', () => {
  let service: AuthService;
  let publicClient: { auth: { getUser: jest.Mock } };
  let adminClient: { auth: { admin: { deleteUser: jest.Mock } } };
  let logSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(async () => {
    jest.clearAllMocks();
    publicClient = { auth: { getUser: jest.fn() } };
    adminClient = { auth: { admin: { deleteUser: jest.fn() } } };
    // The service builds the public client eagerly (constructor) and the admin
    // client lazily (first deleteAccount call); tell createClient() which one
    // to hand back by the key it was called with, same as the real SDK would
    // route by credential.
    mockCreateClient.mockImplementation((_url: string, key: string) =>
      key === configValues.SUPABASE_SERVICE_ROLE_KEY ? adminClient : publicClient,
    );

    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  describe('getUser', () => {
    it('returns id, email and role when Supabase confirms the token', async () => {
      publicClient.auth.getUser.mockResolvedValue({
        data: { user: { id: 'u1', email: 'a@b.com', role: 'authenticated' } },
        error: null,
      });

      const result = await service.getUser('token');

      expect(result).toEqual({ id: 'u1', email: 'a@b.com', role: 'authenticated' });
      expect(publicClient.auth.getUser).toHaveBeenCalledWith('token');
    });

    it('defaults a missing email to an empty string and a missing role to "authenticated"', async () => {
      publicClient.auth.getUser.mockResolvedValue({
        data: { user: { id: 'u1', email: null, role: null } },
        error: null,
      });

      const result = await service.getUser('token');

      expect(result).toEqual({ id: 'u1', email: '', role: 'authenticated' });
    });

    it('throws a generic UnauthorizedException when Supabase reports an error, without leaking its message', async () => {
      publicClient.auth.getUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'jwt malformed: internal supabase diagnostic detail' },
      });

      await expect(service.getUser('bad-token')).rejects.toThrow(UnauthorizedException);
      await expect(service.getUser('bad-token')).rejects.toThrow('Invalid or expired token');
    });

    it('throws UnauthorizedException when Supabase returns no error but also no user', async () => {
      publicClient.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });

      await expect(service.getUser('token')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('deleteAccount', () => {
    const userId = 'user-1';

    it('deletes saved items before deleting the Supabase user', async () => {
      const callOrder: string[] = [];
      mockPrisma.savedItem.deleteMany.mockImplementation(() => {
        callOrder.push('savedItems');
        return Promise.resolve({ count: 0 });
      });
      adminClient.auth.admin.deleteUser.mockImplementation(() => {
        callOrder.push('supabaseUser');
        return Promise.resolve({ error: null });
      });

      await service.deleteAccount(userId);

      expect(callOrder).toEqual(['savedItems', 'supabaseUser']);
      expect(mockPrisma.savedItem.deleteMany).toHaveBeenCalledWith({ where: { userId } });
      expect(adminClient.auth.admin.deleteUser).toHaveBeenCalledWith(userId);
    });

    it('leaves the Supabase user intact when saved-items deletion fails, so the user can retry', async () => {
      mockPrisma.savedItem.deleteMany.mockRejectedValue(new Error('connection reset'));

      await expect(service.deleteAccount(userId)).rejects.toThrow('Failed to delete account');

      expect(adminClient.auth.admin.deleteUser).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(userId));
    });

    it('surfaces a failure when the Supabase user deletion fails after saved items are already gone', async () => {
      mockPrisma.savedItem.deleteMany.mockResolvedValue({ count: 2 });
      adminClient.auth.admin.deleteUser.mockResolvedValue({
        error: { message: 'service unavailable' },
      });

      await expect(service.deleteAccount(userId)).rejects.toThrow('Failed to delete account');
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(userId));
    });

    it('logs an audit line naming the user once both steps succeed', async () => {
      mockPrisma.savedItem.deleteMany.mockResolvedValue({ count: 1 });
      adminClient.auth.admin.deleteUser.mockResolvedValue({ error: null });

      await service.deleteAccount(userId);

      expect(logSpy).toHaveBeenCalledWith(expect.stringContaining(userId));
    });
  });
});
