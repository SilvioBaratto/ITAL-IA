import { Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { LoggingMiddleware } from './logging.middleware';

describe('LoggingMiddleware', () => {
  let logSpy: jest.SpyInstance;
  const middleware = new LoggingMiddleware();

  beforeEach(() => {
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  function runRequest(path: string, originalUrl: string, statusCode = 200): void {
    let finishHandler: () => void = () => undefined;
    const req = { method: 'GET', path, originalUrl } as unknown as Request;
    const res = {
      statusCode,
      on: (event: string, handler: () => void) => {
        if (event === 'finish') {
          finishHandler = handler;
        }
      },
    } as unknown as Response;
    const next = jest.fn();

    middleware.use(req, res, next);
    finishHandler();

    expect(next).toHaveBeenCalledTimes(1);
  }

  it('logs the path without the query string', () => {
    runRequest(
      '/api/v1/comuni/nearest',
      '/api/v1/comuni/nearest?latitude=45.64&longitude=13.77',
      200,
    );

    expect(logSpy).toHaveBeenCalledTimes(1);
    const [loggedMessage] = logSpy.mock.calls[0] as [string];
    expect(loggedMessage).toMatch(/^GET \/api\/v1\/comuni\/nearest 200 - \d+ms$/);
    expect(loggedMessage).not.toContain('latitude');
    expect(loggedMessage).not.toContain('?');
  });

  it('does not leak a search term passed as a query parameter', () => {
    runRequest(
      '/api/v1/saved-items/check',
      '/api/v1/saved-items/check?name=Trattoria+da+Mario',
      200,
    );

    const [loggedMessage] = logSpy.mock.calls[0] as [string];
    expect(loggedMessage).not.toContain('Trattoria');
  });
});
