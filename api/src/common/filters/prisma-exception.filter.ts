import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../../generated/prisma/client';
import { buildErrorBody, describeRequest, sendErrorBody } from './error-body';

/** Client-facing status and message for one Prisma error code. */
interface PrismaErrorMapping {
  status: number;
  message: string;
}

/** Message of a 500 caused by a Prisma error no mapping covers. */
export const DATABASE_ERROR_MESSAGE = 'Database error';

/**
 * Client-facing answer for each Prisma error code that a caller can cause.
 *
 * The messages are fixed on purpose. Prisma's own text and `meta` name constraint columns, which
 * would let a client enumerate the schema or probe for existing values.
 */
export const PRISMA_ERROR_MAP: Readonly<Record<string, PrismaErrorMapping>> = {
  P2002: { status: HttpStatus.CONFLICT, message: 'A record with these details already exists' },
  P2003: { status: HttpStatus.BAD_REQUEST, message: 'Foreign key constraint failed' },
  P2025: { status: HttpStatus.NOT_FOUND, message: 'Record not found' },
};

function findMapping(code: string): PrismaErrorMapping | undefined {
  // An own-property check, so a code such as "constructor" cannot resolve to an inherited member.
  return Object.hasOwn(PRISMA_ERROR_MAP, code) ? PRISMA_ERROR_MAP[code] : undefined;
}

/**
 * Maps known Prisma request errors to the shared error body. Codes in PRISMA_ERROR_MAP are caller
 * mistakes and log one warning line carrying only the code; any other code is an unexpected
 * database failure, answered with a fixed 500 and logged with the error itself.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaClientExceptionFilter implements ExceptionFilter<Prisma.PrismaClientKnownRequestError> {
  private readonly logger = new Logger(PrismaClientExceptionFilter.name);

  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const summary = `Prisma error ${exception.code} on ${describeRequest(request)}`;
    const mapping = findMapping(exception.code);
    const { status, message } = mapping ?? {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: DATABASE_ERROR_MESSAGE,
    };
    if (mapping === undefined) {
      this.logger.error({ err: exception }, summary);
    } else {
      this.logger.warn(summary);
    }
    sendErrorBody(http.getResponse<Response>(), buildErrorBody({ status, message, request }));
  }
}
