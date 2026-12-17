/** Validates src/common/filters/prisma-exception.filter.ts. No coverage existed before this. */
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import {
  DATABASE_ERROR_MESSAGE,
  PRISMA_ERROR_MAP,
  PrismaClientExceptionFilter,
} from './prisma-exception.filter';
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

function knownRequestError(
  code: string,
  meta: Record<string, unknown> = {},
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('a column constraint failed', {
    code,
    clientVersion: 'test',
    meta,
  });
}

describe('PRISMA_ERROR_MAP', () => {
  it('maps P2002, P2003 and P2025 to their fixed status and message', () => {
    expect(PRISMA_ERROR_MAP).toEqual({
      P2002: { status: 409, message: 'A record with these details already exists' },
      P2003: { status: 400, message: 'Foreign key constraint failed' },
      P2025: { status: 404, message: 'Record not found' },
    });
  });
});

describe('PrismaClientExceptionFilter', () => {
  let filter: PrismaClientExceptionFilter;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new PrismaClientExceptionFilter();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['P2002', 409, 'Conflict', 'A record with these details already exists'],
    ['P2025', 404, 'Not Found', 'Record not found'],
    ['P2003', 400, 'Bad Request', 'Foreign key constraint failed'],
  ])(
    'when the code is %s, then it answers %d %s with the fixed message',
    (code, status, reason, message) => {
      const response = createFakeResponse();

      filter.catch(
        knownRequestError(code, { target: ['users_email_key'] }),
        httpHostOf(requestOf(), response),
      );

      expect(response.status).toHaveBeenCalledWith(status);
      expect(sentErrorBody(response)).toMatchObject({ statusCode: status, error: reason, message });
    },
  );

  it('when the code is mapped, then exactly one warning is logged carrying the code and nothing else', () => {
    filter.catch(knownRequestError('P2002'), httpHostOf(requestOf(), createFakeResponse()));

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
    const [summary] = warnSpy.mock.calls[0] as [string];
    expect(summary).toContain('P2002');
  });

  it('when the code is mapped, then constraint columns and meta never reach the client', () => {
    const response = createFakeResponse();

    filter.catch(
      knownRequestError('P2002', { target: ['users_email_key'], cause: 'duplicate email' }),
      httpHostOf(requestOf(), response),
    );

    expect(JSON.stringify(sentErrorBody(response))).not.toMatch(/users_email_key|duplicate email/);
  });

  it('when the code is unmapped, then it answers 500 with the generic database message', () => {
    const response = createFakeResponse();

    filter.catch(knownRequestError('P2034'), httpHostOf(requestOf(), response));

    expect(response.status).toHaveBeenCalledWith(500);
    expect(sentErrorBody(response)).toMatchObject({
      statusCode: 500,
      error: 'Internal Server Error',
      message: DATABASE_ERROR_MESSAGE,
    });
  });

  it('when the code is unmapped, then it is logged once as an error carrying {err: exception}', () => {
    const exception = knownRequestError('P2034');

    filter.catch(exception, httpHostOf(requestOf(), createFakeResponse()));

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    const [fields] = errorSpy.mock.calls[0] as [{ err: unknown }];
    expect(fields.err).toBe(exception);
  });

  it.each(['constructor', 'toString', '__proto__'])(
    'when the code is an inherited-property name (%s), then it is treated as unmapped',
    (code) => {
      const response = createFakeResponse();

      filter.catch(knownRequestError(code), httpHostOf(requestOf(), response));

      expect(sentErrorBody(response)).toMatchObject({
        statusCode: 500,
        message: DATABASE_ERROR_MESSAGE,
      });
    },
  );

  it('when the response headers are already sent, then the connection is ended and no body is written', () => {
    const response = createFakeResponse();
    response.headersSent = true;

    filter.catch(knownRequestError('P2002'), httpHostOf(requestOf(), response));

    expect(response.end).toHaveBeenCalledTimes(1);
    expect(response.json).not.toHaveBeenCalled();
  });
});
