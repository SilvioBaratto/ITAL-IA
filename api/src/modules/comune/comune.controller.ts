import { Controller, Get, Header, HttpStatus, NotFoundException, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseSchema } from '../../common/serialization/response-schema.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ComuneService } from './comune.service';
import { ComuneQuerySchema, type ComuneQueryDto } from './dto/comune-query.dto';
import { PaginatedComuneResponseSchema } from './dto/comune-response.dto';
import {
  NearestComuneQuerySchema,
  type NearestComuneQueryDto,
} from './dto/nearest-comune-query.dto';
import { NearestComuneResponseSchema } from './dto/nearest-comune-response.dto';

/** Exposes read-only comune lookup: by region (paginated) and by nearest coordinates. */
@ApiTags('Comuni')
@Controller('comuni')
export class ComuneController {
  constructor(private readonly comuneService: ComuneService) {}

  @Get('nearest')
  @Public()
  @Header('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
  @ApiOperation({ summary: 'Find the nearest comune to given coordinates' })
  @ResponseSchema(HttpStatus.OK, NearestComuneResponseSchema)
  async findNearest(@Query({ schema: NearestComuneQuerySchema }) query: NearestComuneQueryDto) {
    const result = await this.comuneService.findNearest(query.latitude, query.longitude);
    if (!result) {
      throw new NotFoundException('No comune found near the given coordinates');
    }
    return result;
  }

  @Get()
  @Public()
  @Header('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
  @ApiOperation({ summary: 'List comuni by region with coordinates' })
  @ResponseSchema(HttpStatus.OK, PaginatedComuneResponseSchema)
  async findByRegion(@Query({ schema: ComuneQuerySchema }) query: ComuneQueryDto) {
    return this.comuneService.findByRegion(query);
  }
}
