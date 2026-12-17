import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  ParseUUIDPipe,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  Logger,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { SavedItemsService } from './saved-items.service';
import {
  CreateSavedItemDto,
  ListSavedItemsQueryDto,
  CheckSavedItemQueryDto,
  SavedItemResponseDto,
  PaginatedSavedItemsResponseDto,
  CheckSavedItemResponseDto,
} from './dto/saved-item.dto';

/** Express request as seen after `SupabaseAuthGuard` has attached the caller's identity. */
interface AuthenticatedRequest {
  user: { id: string };
}

@ApiTags('SavedItems')
@ApiBearerAuth()
@Controller('saved-items')
export class SavedItemsController {
  private readonly logger = new Logger(SavedItemsController.name);

  constructor(private readonly savedItemsService: SavedItemsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Upsert a saved item for the authenticated user' })
  @ZodResponse({ type: SavedItemResponseDto })
  async upsert(@Body() dto: CreateSavedItemDto, @Request() req: AuthenticatedRequest) {
    const userId = req.user.id;
    return this.savedItemsService.upsert(userId, dto);
  }

  @Get('check')
  @ApiOperation({ summary: 'Check if an item is already saved' })
  @ZodResponse({ type: CheckSavedItemResponseDto })
  async check(@Query() query: CheckSavedItemQueryDto, @Request() req: AuthenticatedRequest) {
    const userId = req.user.id;
    return this.savedItemsService.check(userId, query);
  }

  @Get()
  @ApiOperation({
    summary:
      'List saved items for the authenticated user, optionally filtered by region or category',
  })
  @ZodResponse({ type: PaginatedSavedItemsResponseDto })
  async list(@Query() query: ListSavedItemsQueryDto, @Request() req: AuthenticatedRequest) {
    const userId = req.user.id;
    return this.savedItemsService.listForUser(userId, query);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a saved item (verifies user ownership)' })
  async delete(@Param('id', ParseUUIDPipe) id: string, @Request() req: AuthenticatedRequest) {
    const userId = req.user.id;
    await this.savedItemsService.delete(id, userId);
  }
}
