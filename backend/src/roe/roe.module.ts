import { Module } from '@nestjs/common';
import { ROEController } from './roe.controller';
import { ROEService } from './roe.service';

@Module({
  controllers: [ROEController],
  providers: [ROEService],
  exports: [ROEService],
})
export class ROEModule {}