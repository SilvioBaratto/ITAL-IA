/**
 * Exercises the global request-validation pipe, response-serialization interceptor, and HTTP
 * exception filter together through a real HTTP request/response cycle — a controller-method
 * unit test bypasses all three and would never catch a broken `{ schema }` binding or a broken
 * `APP_PIPE`/`APP_INTERCEPTOR` registration in `app.module.ts`.
 */
import {
  Controller,
  Get,
  HttpStatus,
  INestApplication,
  Query,
  StandardSchemaSerializerInterceptor,
} from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { z } from 'zod';
import { ResponseSchema } from '../serialization/response-schema.decorator';
import { createSchemaValidationPipe } from '../pipes/schema-validation.pipe';
import { HttpExceptionFilter } from './http-exception.filter';

const ProbeQuerySchema = z.object({
  regionId: z.string().max(50),
});
type ProbeQueryDto = z.infer<typeof ProbeQuerySchema>;

const ProbeResponseSchema = z.object({
  id: z.string(),
  regionId: z.string(),
});
type ProbeResponseDto = z.infer<typeof ProbeResponseSchema>;

const UNDECLARED_FIELD_VALUE = 'must-not-reach-client';

/**
 * Builds a response that also carries a field {@link ProbeResponseSchema} doesn't declare, to
 * prove the global serializer strips it before it reaches the client. Returned through a variable
 * rather than an inline object literal: TypeScript's excess-property check only fires against a
 * literal checked directly in a typed position, not against a variable holding one, so this still
 * type-checks against the handler's declared `ProbeResponseDto` return type.
 */
function buildResponseWithUndeclaredField(regionId: string): ProbeResponseDto {
  const withExtraField = { id: 'probe-1', regionId, internalDebugField: UNDECLARED_FIELD_VALUE };
  return withExtraField;
}

@Controller('probe')
class ProbeController {
  @Get()
  @ResponseSchema(HttpStatus.OK, ProbeResponseSchema)
  get(@Query({ schema: ProbeQuerySchema }) query: ProbeQueryDto) {
    return buildResponseWithUndeclaredField(query.regionId);
  }
}

describe('global validation pipe + serializer interceptor + exception filter, wired as in production', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [
        { provide: APP_PIPE, useFactory: createSchemaValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
      ],
    }).compile();

    app = module.createNestApplication();
    // Mirrors configureApp()'s configureGlobalFilters(): the pipe/interceptor are registered via
    // APP_PIPE/APP_INTERCEPTOR in the module itself, but filters are wired on the app instance.
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterEach(() => app.close());

  it('rejects a request missing a required query field with 400, the constant message, and per-field issues', async () => {
    const res = await request(app.getHttpServer()).get('/probe');

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(res.body.issues.length).toBeGreaterThan(0);
    for (const issue of res.body.issues) {
      expect(typeof issue.path).toBe('string');
      expect(typeof issue.message).toBe('string');
    }
    expect(res.body.issues[0].path).toContain('regionId');
    expect(JSON.stringify(res.body)).not.toContain(UNDECLARED_FIELD_VALUE);
  });

  it('strips a field the response schema does not declare from a valid request', async () => {
    const res = await request(app.getHttpServer()).get('/probe').query({ regionId: 'friuli' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 'probe-1', regionId: 'friuli' });
    expect(res.body).not.toHaveProperty('internalDebugField');
  });
});
