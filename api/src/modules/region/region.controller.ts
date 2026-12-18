import { Controller, Get, Header, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseSchema } from '../../common/serialization/response-schema.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RegionService } from './region.service';
import { RegionResponseSchema } from './dto/region.dto';

/** Exposes the read-only `/api/v1/regions` listing. */
@ApiTags('Regions')
@Controller('regions')
export class RegionController {
  constructor(private readonly regionService: RegionService) {}

  @Get()
  @Public()
  @Header('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
  @ApiOperation({ summary: 'List all Italian regions with KB availability' })
  @ResponseSchema(HttpStatus.OK, RegionResponseSchema, { many: true })
  async findAll() {
    return this.regionService.findAll();
  }
}
