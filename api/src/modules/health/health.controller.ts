import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ResponseSchema } from '../../common/serialization/response-schema.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import type { IQdrantService } from '../qdrant/qdrant.interface';
import { QDRANT_SERVICE } from '../qdrant/qdrant.tokens';
import { Public } from '../../common/decorators/public.decorator';
import {
  HealthCheckResponseSchema,
  type HealthCheckResponseDto,
} from './dto/health-check-response.dto';

/** Exposes the `/api/v1/health` readiness endpoint. */
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(QDRANT_SERVICE) private readonly qdrant: IQdrantService,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Health check' })
  @ResponseSchema(HttpStatus.OK, HealthCheckResponseSchema)
  @ApiServiceUnavailableResponse({ standardSchema: HealthCheckResponseSchema })
  // Readiness, not liveness: the chat feature is unusable without the
  // database or Qdrant, so a monitor watching only the status code must see
  // a failure here — unlike the bare `/health` in configure-app.ts, which
  // never checks dependencies.
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthCheckResponseDto> {
    const [databaseHealthy, qdrantHealthy] = await Promise.all([
      this.prisma.isHealthy(),
      this.qdrant.isHealthy(),
    ]);
    const allHealthy = databaseHealthy && qdrantHealthy;

    res.status(allHealthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: allHealthy ? 'ok' : 'degraded',
      database: databaseHealthy ? 'connected' : 'disconnected',
      qdrant: qdrantHealthy ? 'connected' : 'disconnected',
    };
  }
}
