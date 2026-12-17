import { Request, Response } from 'express';
import { RequestIdMiddleware } from './request-id.middleware';
import { getCurrentRequestId } from '../logger/request-context';
import { AppLoggerService } from '../logger/app-logger.service';

function mockReqRes(headers: Record<string, string | string[]> = {}): {
  req: Request;
  res: Response;
  setHeader: jest.Mock;
} {
  const setHeader = jest.fn();
  const req = { headers } as unknown as Request;
  const res = { setHeader } as unknown as Response;
  return { req, res, setHeader };
}

/** Waits one microtask turn, so assertions run after a `.then()`-chained next(). */
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Reads the request id, failing loudly if called outside the ALS scope the test expects to be active. */
function requireCurrentRequestId(): string {
  const id = getCurrentRequestId();
  if (!id) throw new Error('expected an active request id scope');
  return id;
}

describe('RequestIdMiddleware', () => {
  const middleware = new RequestIdMiddleware();

  it('generates a fresh request id when none is sent by the client', () => {
    const { req, res, setHeader } = mockReqRes();
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(setHeader).toHaveBeenCalledWith(
      'X-Request-Id',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
  });

  it('reuses an inbound X-Request-Id header instead of generating one', () => {
    const { req, res, setHeader } = mockReqRes({ 'x-request-id': 'upstream-id-123' });
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', 'upstream-id-123');
  });

  it('mints a fresh id instead of echoing a header containing a newline', () => {
    const { req, res, setHeader } = mockReqRes({ 'x-request-id': 'evil\nX-Injected: true' });
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(setHeader).toHaveBeenCalledWith(
      'X-Request-Id',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
  });

  it('mints a fresh id instead of echoing a header over 128 characters', () => {
    const { req, res, setHeader } = mockReqRes({ 'x-request-id': 'a'.repeat(129) });
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(setHeader).toHaveBeenCalledWith(
      'X-Request-Id',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
  });

  it('uses the first value and ignores the rest when the header arrives as an array', () => {
    const { req, res, setHeader } = mockReqRes({
      'x-request-id': ['first-id', 'second-id'],
    });
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', 'first-id');
  });

  it('makes the request id available to getCurrentRequestId() inside next()', () => {
    const { req, res } = mockReqRes({ 'x-request-id': 'req-abc' });
    let seenInsideNext: string | undefined;

    middleware.use(req, res, () => {
      seenInsideNext = getCurrentRequestId();
    });

    expect(seenInsideNext).toBe('req-abc');
  });

  it('returns undefined outside of any request context', () => {
    expect(getCurrentRequestId()).toBeUndefined();
  });

  it("keeps two concurrent requests from seeing each other's request id", async () => {
    const { req: reqA, res: resA } = mockReqRes({ 'x-request-id': 'request-A' });
    const { req: reqB, res: resB } = mockReqRes({ 'x-request-id': 'request-B' });
    const seenByA: string[] = [];
    const seenByB: string[] = [];

    // Simulates two requests whose async work interleaves, as it would
    // under real concurrent load — each `next()` yields to the other via
    // setImmediate before reading the id back out of AsyncLocalStorage.
    const handlingA = new Promise<void>((resolve) => {
      middleware.use(reqA, resA, () => {
        // `next` is typed as a synchronous void-returning callback; the
        // middleware fires it and moves on, so the async work below must
        // run detached rather than be returned as this callback's result.
        void (async () => {
          seenByA.push(requireCurrentRequestId());
          await flushMicrotasks();
          seenByA.push(requireCurrentRequestId());
          resolve();
        })();
      });
    });
    const handlingB = new Promise<void>((resolve) => {
      middleware.use(reqB, resB, () => {
        void (async () => {
          seenByB.push(requireCurrentRequestId());
          await flushMicrotasks();
          seenByB.push(requireCurrentRequestId());
          resolve();
        })();
      });
    });

    await Promise.all([handlingA, handlingB]);

    expect(seenByA).toEqual(['request-A', 'request-A']);
    expect(seenByB).toEqual(['request-B', 'request-B']);
  });

  it("tags each concurrent request's log lines with its own requestId end-to-end", async () => {
    const logger = new AppLoggerService();
    const stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    type LogLine = { requestId?: string; message: string };
    const linesFor = (requestId: string): LogLine[] =>
      (stdoutSpy.mock.calls as unknown[][])
        .map(([raw]) => JSON.parse(raw as string) as LogLine)
        .filter((line) => line.requestId === requestId);

    const { req: reqA, res: resA } = mockReqRes({ 'x-request-id': 'log-request-A' });
    const { req: reqB, res: resB } = mockReqRes({ 'x-request-id': 'log-request-B' });

    const handlingA = new Promise<void>((resolve) => {
      middleware.use(reqA, resA, () => {
        void (async () => {
          logger.log('handling A, step 1', 'SomeController');
          await flushMicrotasks();
          logger.log('handling A, step 2', 'SomeController');
          resolve();
        })();
      });
    });
    const handlingB = new Promise<void>((resolve) => {
      middleware.use(reqB, resB, () => {
        void (async () => {
          logger.log('handling B, step 1', 'SomeController');
          await flushMicrotasks();
          logger.log('handling B, step 2', 'SomeController');
          resolve();
        })();
      });
    });

    try {
      await Promise.all([handlingA, handlingB]);

      expect(linesFor('log-request-A').map((line) => line.message)).toEqual([
        'handling A, step 1',
        'handling A, step 2',
      ]);
      expect(linesFor('log-request-B').map((line) => line.message)).toEqual([
        'handling B, step 1',
        'handling B, step 2',
      ]);
    } finally {
      stdoutSpy.mockRestore();
    }
  });
});
