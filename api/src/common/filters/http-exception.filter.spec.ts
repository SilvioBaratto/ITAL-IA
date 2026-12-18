/** Validates src/common/filters/http-exception.filter.ts. */
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { HttpException, Logger, NotFoundException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { SchemaValidationException } from '../pipes/schema-validation.pipe';
import { HttpExceptionFilter } from './http-exception.filter';
import type { ErrorBody } from './error-body';

/** Response stand-in with just the Express members the filter calls. */
interface FakeResponse {
  headersSent: boolean;
  status: jest.Mock;
  json: jest.Mock;
  end: jest.Mock;
}

function createFakeResponse(): FakeResponse {
  const response: FakeResponse = {
    headersSent: false,
    status: jest.fn(),
    json: jest.fn(),
    end: jest.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

function sentErrorBody(response: FakeResponse): ErrorBody {
  const [body] = response.json.mock.calls[0] as [ErrorBody];
  return body;
}

function httpHostOf(request: object, response: FakeResponse): ArgumentsHost {
  return new ExecutionContextHost([request, response]);
}

function requestOf(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    method: 'GET',
    baseUrl: '',
    path: '/api/v1/items',
    originalUrl: '/api/v1/items',
    id: 'req-42',
    ...overrides,
  };
}

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('when an HttpException is thrown, then its status, message and the standard reason phrase are kept', () => {
    const response = createFakeResponse();

    filter.catch(new HttpException('nope', 403), httpHostOf(requestOf(), response));

    expect(response.status).toHaveBeenCalledWith(403);
    expect(sentErrorBody(response)).toMatchObject({
      statusCode: 403,
      error: 'Forbidden',
      message: 'nope',
    });
  });

  it('when answered, then the body carries requestId, a query-free path and an ISO timestamp', () => {
    const response = createFakeResponse();
    const request = requestOf({ originalUrl: '/api/v1/items?token=secret' });

    filter.catch(new HttpException('nope', 403), httpHostOf(request, response));

    const body = sentErrorBody(response);
    expect(body.requestId).toBe('req-42');
    expect(body.path).toBe('/api/v1/items');
    expect(() => new Date(body.timestamp).toISOString()).not.toThrow();
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });

  it('when a 4xx HttpException is thrown, then nothing is logged', () => {
    filter.catch(new HttpException('nope', 403), httpHostOf(requestOf(), createFakeResponse()));

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('when a 5xx HttpException without a cause is thrown, then one warning names the method, path and requestId', () => {
    filter.catch(new HttpException('down', 503), httpHostOf(requestOf(), createFakeResponse()));

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
    const [summary] = warnSpy.mock.calls[0] as [string];
    expect(summary).toContain('GET');
    expect(summary).toContain('/api/v1/items');
    expect(summary).toContain('req-42');
  });

  it('when a 5xx HttpException carries a cause, then it is logged once as an error with {err: cause}', () => {
    const cause = new Error('upstream failure');

    filter.catch(
      new HttpException('down', 503, { cause }),
      httpHostOf(requestOf(), createFakeResponse()),
    );

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [fields] = errorSpy.mock.calls[0] as [{ err: unknown }];
    expect(fields.err).toBe(cause);
  });

  it('when the exception is "request entity too large" with status 413, then the reason phrase is Payload Too Large', () => {
    const response = createFakeResponse();

    filter.catch(
      new HttpException('request entity too large', 413),
      httpHostOf(requestOf(), response),
    );

    expect(sentErrorBody(response).error).toBe('Payload Too Large');
  });

  it("when Nest's router 404 matches the request, then it is replaced with the fixed message and no query string leaks", () => {
    const response = createFakeResponse();
    const request = requestOf({ originalUrl: '/api/v1/nope?token=secret', path: '/nope' });

    filter.catch(
      new NotFoundException('Cannot GET /api/v1/nope?token=secret'),
      httpHostOf(request, response),
    );

    const body = sentErrorBody(response);
    expect(body.message).toBe('Route not found');
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('when an application throws its own not-found message, then it is kept as-is', () => {
    const response = createFakeResponse();

    filter.catch(new NotFoundException('Region not found'), httpHostOf(requestOf(), response));

    expect(sentErrorBody(response).message).toBe('Region not found');
  });

  it('when a SchemaValidationException is thrown, then the body carries 400, the constant message and one issue per field', () => {
    const response = createFakeResponse();
    const exception = new SchemaValidationException([
      { path: ['name'], message: 'Required' },
      { path: ['age'], message: 'Expected number' },
    ]);

    filter.catch(exception, httpHostOf(requestOf(), response));

    const body = sentErrorBody(response);
    expect(body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Validation failed',
    });
    expect(body.issues).toEqual([
      { path: 'name', message: 'Required' },
      { path: 'age', message: 'Expected number' },
    ]);
  });

  it('when a plain 400 HttpException is thrown, then the body carries no issues key', () => {
    const response = createFakeResponse();

    filter.catch(new HttpException('bad input', 400), httpHostOf(requestOf(), response));

    expect(sentErrorBody(response)).not.toHaveProperty('issues');
  });

  it('when an unexpected error is thrown, then the fixed message is sent and the real text never reaches the client', () => {
    const response = createFakeResponse();

    filter.catch(
      new Error('column "ssn" violates not-null constraint'),
      httpHostOf(requestOf(), response),
    );

    const body = sentErrorBody(response);
    expect(body).toMatchObject({ statusCode: 500, message: 'Internal server error' });
    expect(JSON.stringify(body)).not.toContain('ssn');
  });

  it('when an unexpected error is thrown, then it is logged once as an error carrying {err}', () => {
    const error = new Error('boom');

    filter.catch(error, httpHostOf(requestOf(), createFakeResponse()));

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [fields] = errorSpy.mock.calls[0] as [{ err: unknown }];
    expect(fields.err).toBe(error);
  });

  it('when a thrown value is not an Error, then it is still logged', () => {
    filter.catch('just a string', httpHostOf(requestOf(), createFakeResponse()));

    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it.each([[undefined], [null], [42]])(
    'when the request carries no usable id (%j), then the body has no requestId',
    (id) => {
      const response = createFakeResponse();

      filter.catch(new HttpException('nope', 404), httpHostOf(requestOf({ id }), response));

      expect(sentErrorBody(response)).not.toHaveProperty('requestId');
    },
  );

  it('when the response headers are already sent, then the connection is ended and no second body is written', () => {
    const response = createFakeResponse();
    response.headersSent = true;

    filter.catch(new HttpException('nope', 500), httpHostOf(requestOf(), response));

    expect(response.end).toHaveBeenCalledTimes(1);
    expect(response.json).not.toHaveBeenCalled();
  });
});
