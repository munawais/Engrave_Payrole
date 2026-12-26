import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { PayrollRulesService } from './payroll-rules.service';

@Module({
  imports: [PrismaModule],
  providers: [PayrollRulesService],
  exports: [PayrollRulesService],
})
export class PayrollRulesModule {}
