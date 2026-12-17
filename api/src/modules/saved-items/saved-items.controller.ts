import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  Logger,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ResponseSchema } from '../../common/serialization/response-schema.decorator';
import { UuidParamSchema, type UuidParamDto } from '../../common/dto/uuid-param.dto';
import { SavedItemsService } from './saved-items.service';
import {
  CreateSavedItemSchema,
  ListSavedItemsQuerySchema,
  CheckSavedItemQuerySchema,
  SavedItemResponseSchema,
  PaginatedSavedItemsResponseSchema,
  CheckSavedItemResponseSchema,
  type CreateSavedItemDto,
  type ListSavedItemsQueryDto,
  type CheckSavedItemQueryDto,
} from './dto/saved-item.dto';

/** Express request as seen after `SupabaseAuthGuard` has attached the caller's identity. */
interface AuthenticatedRequest {
  user: { id: string };
}

/** Manages the authenticated user's bookmarked places, restaurants and events. */
@ApiTags('SavedItems')
@ApiBearerAuth()
@Controller('saved-items')
export class SavedItemsController {
  private readonly logger = new Logger(SavedItemsController.name);

  constructor(private readonly savedItemsService: SavedItemsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Upsert a saved item for the authenticated user' })
  @ResponseSchema(HttpStatus.OK, SavedItemResponseSchema)
  async upsert(
    @Body({ schema: CreateSavedItemSchema }) dto: CreateSavedItemDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const userId = req.user.id;
    return this.savedItemsService.upsert(userId, dto);
  }

  @Get('check')
  @ApiOperation({ summary: 'Check if an item is already saved' })
  @ResponseSchema(HttpStatus.OK, CheckSavedItemResponseSchema)
  async check(
    @Query({ schema: CheckSavedItemQuerySchema }) query: CheckSavedItemQueryDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const userId = req.user.id;
    return this.savedItemsService.check(userId, query);
  }

  @Get()
  @ApiOperation({
    summary:
      'List saved items for the authenticated user, optionally filtered by region or category',
  })
  @ResponseSchema(HttpStatus.OK, PaginatedSavedItemsResponseSchema)
  async list(
    @Query({ schema: ListSavedItemsQuerySchema }) query: ListSavedItemsQueryDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const userId = req.user.id;
    return this.savedItemsService.listForUser(userId, query);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a saved item (verifies user ownership)' })
  async delete(
    @Param({ schema: UuidParamSchema }) { id }: UuidParamDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const userId = req.user.id;
    await this.savedItemsService.delete(id, userId);
  }
}
