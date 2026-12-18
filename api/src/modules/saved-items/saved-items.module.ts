import { Module } from '@nestjs/common';
import { SavedItemsController } from './saved-items.controller';
import { SavedItemsService } from './saved-items.service';
import { PoiModule } from '../poi/poi.module';
import { AuditModule } from '../../common/audit/audit.module';
import { SAVED_ITEMS_REPOSITORY, PrismaSavedItemsRepository } from './saved-items.repository';

@Module({
  imports: [PoiModule, AuditModule],
  controllers: [SavedItemsController],
  providers: [
    SavedItemsService,
    { provide: SAVED_ITEMS_REPOSITORY, useClass: PrismaSavedItemsRepository },
  ],
  exports: [SAVED_ITEMS_REPOSITORY],
})
export class SavedItemsModule {}
