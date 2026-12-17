import { Controller, Get, Header, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseSchema } from '../../common/serialization/response-schema.decorator';
import { UuidParamSchema, type UuidParamDto } from '../../common/dto/uuid-param.dto';
import { Public } from '../../common/decorators/public.decorator';
import { PoiService } from './poi.service';
import {
  PoiQuerySchema,
  PoiStatsQuerySchema,
  type PoiQueryDto,
  type PoiStatsQueryDto,
} from './dto/poi-query.dto';
import {
  PaginatedPoiResponseSchema,
  PoiResponseSchema,
  PoiStatItemSchema,
  RelatedPoiItemSchema,
} from './dto/poi-response.dto';

/** Exposes read-only POI lookup, filtered by region/comune/category, plus per-POI detail and related items. */
@ApiTags('PointsOfInterest')
@Controller('poi')
export class PoiController {
  constructor(private readonly poiService: PoiService) {}

  @Get()
  @Public()
  @Header('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  @ApiOperation({
    summary: 'List POIs with pagination, optionally filtered by regionId and/or category',
  })
  @ResponseSchema(HttpStatus.OK, PaginatedPoiResponseSchema)
  async findAll(@Query({ schema: PoiQuerySchema }) query: PoiQueryDto) {
    return this.poiService.findAll(query);
  }

  @Get('stats')
  @Public()
  @Header('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  @ApiOperation({
    summary: 'POI counts grouped by category, optionally filtered by regionId and/or comuneId',
  })
  @ResponseSchema(HttpStatus.OK, PoiStatItemSchema, { many: true })
  async getStats(@Query({ schema: PoiStatsQuerySchema }) query: PoiStatsQueryDto) {
    return this.poiService.getStats(query.regionId, query.comuneId);
  }

  @Get(':id')
  @Public()
  @Header('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  @ApiOperation({ summary: 'Get a single POI with full details including region' })
  @ResponseSchema(HttpStatus.OK, PoiResponseSchema)
  async findOne(@Param({ schema: UuidParamSchema }) { id }: UuidParamDto) {
    return this.poiService.findOne(id);
  }

  @Get(':id/related')
  @Public()
  @Header('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  @ApiOperation({ summary: 'Get up to 4 related POIs (same category + region, excluding current)' })
  @ResponseSchema(HttpStatus.OK, RelatedPoiItemSchema, { many: true })
  async findRelated(@Param({ schema: UuidParamSchema }) { id }: UuidParamDto) {
    return this.poiService.findRelated(id);
  }
}
