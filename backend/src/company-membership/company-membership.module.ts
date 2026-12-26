import { Module } from '@nestjs/common';
import { CompanyMembershipController } from './company-membership.controller';
import { CompanyMembershipService } from './company-membership.service';
import { PrismaModule } from '../prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CompanyMembershipController],
  providers: [CompanyMembershipService],
  exports: [CompanyMembershipService],
})
export class CompanyMembershipModule {}
