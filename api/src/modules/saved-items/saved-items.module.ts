import { Module } from '@nestjs/common';
import { SavedItemsController } from './saved-items.controller';
import { SavedItemsService } from './saved-items.service';
import { PoiModule } from '../poi/poi.module';
import { AuditModule } from '../../common/audit/audit.module';

@Module({
  imports: [PoiModule, AuditModule],
  controllers: [SavedItemsController],
  providers: [SavedItemsService],
})
export class SavedItemsModule {}
