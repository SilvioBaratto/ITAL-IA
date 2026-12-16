import { ArgumentsHost, Catch, HttpStatus, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '../../../generated/prisma/client';
import { Request, Response } from 'express';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaClientExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(PrismaClientExceptionFilter.name);

  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // Full detail (constraint columns, meta.cause) is server-side only —
    // it can reveal schema/column names to the client, so the response
    // below always uses a generic message.
    this.logger.error(
      `Prisma error ${exception.code} on ${request.url}: ${exception.message}`,
      exception.stack,
    );

    const respond = (status: HttpStatus, message: string, error: string) =>
      response.status(status).json({
        statusCode: status,
        error,
        message,
        path: request.url,
        timestamp: new Date().toISOString(),
      });

    switch (exception.code) {
      case 'P2002':
        respond(HttpStatus.CONFLICT, 'A record with these details already exists', 'Conflict');
        break;
      case 'P2025':
        respond(HttpStatus.NOT_FOUND, 'Record not found', 'Not Found');
        break;
      case 'P2003':
        respond(HttpStatus.BAD_REQUEST, 'Foreign key constraint failed', 'Bad Request');
        break;
      default:
        respond(HttpStatus.INTERNAL_SERVER_ERROR, 'Database error', 'Internal Server Error');
        break;
    }
  }
}
