/** Validates src/common/filters/error-body.ts: the body and the log line an error reports. */
import type { Request, Response } from 'express';
import { buildErrorBody, describeRequest, requestPathOf, sendErrorBody } from './error-body';

const CREDENTIAL = 'hunter2';

function expressRequest(fields: {
  baseUrl: string;
  path: string;
  originalUrl: string;
  id?: unknown;
}): Request {
  return { method: 'GET', id: 'req-1', ...fields } as unknown as Request;
}

/** Response stand-in with just the Express members {@link sendErrorBody} calls. */
interface FakeResponse {
  headersSent: boolean;
  status: jest.Mock;
  json: jest.Mock;
  end: jest.Mock;
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    headersSent: false,
    status: jest.fn(),
    json: jest.fn(),
    end: jest.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

describe('requestPathOf', () => {
  it.each([
    [
      'a route matched at the application level',
      { baseUrl: '', path: '/api/v1/items/42', originalUrl: '/api/v1/items/42?token=secret' },
      '/api/v1/items/42',
    ],
    [
      'the not-found handler NestJS 12 mounts under the global prefix',
      { baseUrl: '/api/v1', path: '/missing', originalUrl: '/api/v1/missing?token=secret' },
      '/api/v1/missing',
    ],
    [
      'an absolute-form request target that carries credentials',
      {
        baseUrl: '/api/v1',
        path: '/missing',
        originalUrl: `http://user:${CREDENTIAL}@host/api/v1/missing?token=secret`,
      },
      '/api/v1/missing',
    ],
  ])(
    'when the request comes through %s, then the path is the full path alone',
    (_label, fields, path) => {
      expect(requestPathOf(expressRequest(fields))).toBe(path);
    },
  );
});

describe('error body and log line', () => {
  const absoluteForm = expressRequest({
    baseUrl: '',
    path: '/api/v1/items',
    originalUrl: `http://user:${CREDENTIAL}@host/api/v1/items?token=secret`,
  });

  it('when the target is in absolute form, then the body names the path and no credential', () => {
    const body = buildErrorBody({
      status: 500,
      message: 'Internal server error',
      request: absoluteForm,
    });

    expect(body.path).toBe('/api/v1/items');
    expect(JSON.stringify(body)).not.toMatch(new RegExp(`${CREDENTIAL}|secret`));
  });

  it('when the target is in absolute form, then the log line names the path and no credential', () => {
    expect(describeRequest(absoluteForm)).toBe('GET /api/v1/items (requestId: req-1)');
  });

  it('when the request carries an id, then the body carries it as requestId', () => {
    const request = expressRequest({ baseUrl: '', path: '/x', originalUrl: '/x', id: 'abc-123' });

    expect(buildErrorBody({ status: 404, message: 'Route not found', request })).toMatchObject({
      requestId: 'abc-123',
    });
  });

  it.each([[undefined], [null], [42]])(
    'when the request id is %j, then the body carries no requestId key',
    (id) => {
      const request = expressRequest({ baseUrl: '', path: '/x', originalUrl: '/x', id });

      expect(
        buildErrorBody({ status: 404, message: 'Route not found', request }),
      ).not.toHaveProperty('requestId');
    },
  );

  it('when issues are given, then the body includes them', () => {
    const request = expressRequest({ baseUrl: '', path: '/x', originalUrl: '/x' });
    const issues = [{ path: 'name', message: 'Required' }];

    expect(
      buildErrorBody({ status: 400, message: 'Validation failed', request, issues }),
    ).toMatchObject({ issues });
  });

  it('when no issues are given, then the body carries no issues key', () => {
    const request = expressRequest({ baseUrl: '', path: '/x', originalUrl: '/x' });

    expect(
      buildErrorBody({ status: 400, message: 'Validation failed', request }),
    ).not.toHaveProperty('issues');
  });

  it('when the status has no known reason phrase, then error falls back to a generic label', () => {
    const request = expressRequest({ baseUrl: '', path: '/x', originalUrl: '/x' });

    expect(buildErrorBody({ status: 599, message: 'oops', request }).error).toBe('Error');
  });
});

describe('sendErrorBody', () => {
  it('when headers are not yet sent, then the status and body are written', () => {
    const response = fakeResponse();

    sendErrorBody(response as unknown as Response, {
      statusCode: 404,
      error: 'Not Found',
      message: 'Route not found',
      path: '/x',
      timestamp: new Date().toISOString(),
    });

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledTimes(1);
  });

  it('when headers are already sent, then the connection is ended and no body is written', () => {
    const response = fakeResponse();
    response.headersSent = true;

    sendErrorBody(response as unknown as Response, {
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal server error',
      path: '/x',
      timestamp: new Date().toISOString(),
    });

    expect(response.end).toHaveBeenCalledTimes(1);
    expect(response.json).not.toHaveBeenCalled();
  });
});
