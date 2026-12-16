import { Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  let service: PrismaService;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    service = new PrismaService();
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  describe('isHealthy', () => {
    it('returns true and logs nothing when the query succeeds', async () => {
      jest.spyOn(service, '$queryRaw' as never).mockResolvedValue([{ '?column?': 1 }] as never);

      await expect(service.isHealthy()).resolves.toBe(true);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('returns false and logs the underlying error when the query fails', async () => {
      const dbError = new Error('connection refused');
      jest.spyOn(service, '$queryRaw' as never).mockRejectedValue(dbError as never);

      await expect(service.isHealthy()).resolves.toBe(false);

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('connection refused'),
        dbError.stack,
      );
    });
  });
});
