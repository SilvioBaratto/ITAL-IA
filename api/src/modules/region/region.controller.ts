import { Controller, Get, Header, Logger } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { Public } from '../../common/decorators/public.decorator';
import { RegionService } from './region.service';
import { RegionResponseDto } from './dto/region.dto';

@ApiTags('Regions')
@Controller('regions')
export class RegionController {
  private readonly logger = new Logger(RegionController.name);

  constructor(private readonly regionService: RegionService) {}

  @Get()
  @Public()
  @Header('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
  @ApiOperation({ summary: 'List all Italian regions with KB availability' })
  @ZodResponse({ type: [RegionResponseDto] })
  async findAll() {
    return this.regionService.findAll();
  }
}
