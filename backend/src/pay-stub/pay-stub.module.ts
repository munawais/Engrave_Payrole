import { Module } from '@nestjs/common';
import { PayStubController } from './pay-stub.controller';
import { PayStubService } from './pay-stub.service';

@Module({
  controllers: [PayStubController],
  providers: [PayStubService],
  exports: [PayStubService],
})
export class PayStubModule {}