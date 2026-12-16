import { AppLoggerService } from './app-logger.service';
import { requestContextStorage } from './request-context';

describe('AppLoggerService', () => {
  let stdoutSpy: jest.SpyInstance;
  let stderrSpy: jest.SpyInstance;
  const originalLogLevel = process.env.LOG_LEVEL;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
    process.env.LOG_LEVEL = originalLogLevel;
    process.env.NODE_ENV = originalNodeEnv;
  });

  function lastWrittenLine(spy: jest.SpyInstance): Record<string, unknown> {
    const calls = spy.mock.calls as unknown[][];
    const rawLine = calls[calls.length - 1][0];
    return JSON.parse(rawLine as string) as Record<string, unknown>;
  }

  describe('JSON output shape', () => {
    it('writes one JSON object per line with timestamp, level, message and context', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.log('Application started', 'Bootstrap');

      const line = lastWrittenLine(stdoutSpy);
      expect(line).toMatchObject({
        level: 'log',
        message: 'Application started',
        context: 'Bootstrap',
      });
      expect(typeof line.timestamp).toBe('string');
      expect(new Date(line.timestamp as string).toISOString()).toBe(line.timestamp);
    });

    it('omits the context field entirely when no context is passed', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.log('no context here');

      const line = lastWrittenLine(stdoutSpy);
      expect(line).not.toHaveProperty('context');
    });

    it('omits requestId when no AsyncLocalStorage context is active', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.log('startup log', 'Bootstrap');

      const line = lastWrittenLine(stdoutSpy);
      expect(line).not.toHaveProperty('requestId');
    });

    it('includes requestId when called inside a request context', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      requestContextStorage.run({ requestId: 'req-123' }, () => {
        logger.log('handled request', 'SomeController');
      });

      const line = lastWrittenLine(stdoutSpy);
      expect(line.requestId).toBe('req-123');
    });

    it('splits a stack trace from the context on error(message, stack, context)', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();
      const stack = 'Error: boom\n    at Object.<anonymous> (/app/src/foo.ts:1:1)';

      logger.error('boom', stack, 'SomeService');

      const line = lastWrittenLine(stderrSpy);
      expect(line).toMatchObject({
        level: 'error',
        message: 'boom',
        stack,
        context: 'SomeService',
      });
    });

    it('writes log/debug/verbose to stdout and warn/error to stderr', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.log('to stdout');
      logger.debug('to stdout too');
      logger.warn('to stderr');
      logger.error('to stderr too');

      expect(stdoutSpy).toHaveBeenCalledTimes(2);
      expect(stderrSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('log-level filtering', () => {
    it('defaults to error/warn/log in production and drops debug', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.debug('should be dropped');
      logger.log('should be kept');

      expect(stdoutSpy).toHaveBeenCalledTimes(1);
      expect(lastWrittenLine(stdoutSpy).message).toBe('should be kept');
    });

    it('includes debug by default outside production', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.debug('kept in dev');

      expect(stdoutSpy).toHaveBeenCalledTimes(1);
    });

    it('honors an explicit LOG_LEVEL override', () => {
      process.env.NODE_ENV = 'production';
      process.env.LOG_LEVEL = 'error';
      const logger = new AppLoggerService();

      logger.warn('dropped because LOG_LEVEL=error only');
      logger.error('kept');

      expect(stderrSpy).toHaveBeenCalledTimes(1);
      expect(lastWrittenLine(stderrSpy).message).toBe('kept');
    });

    it('respects setLogLevels at runtime', () => {
      delete process.env.LOG_LEVEL;
      const logger = new AppLoggerService();

      logger.setLogLevels(['error']);
      logger.log('dropped after setLogLevels');

      expect(stdoutSpy).not.toHaveBeenCalled();
    });
  });
});
