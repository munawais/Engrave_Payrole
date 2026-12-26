import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { PayrollRulesModule } from '../payroll-rules/payroll-rules.module';
import { PayrollController } from './payroll.controller';
import { PayrollCalculationService } from './payroll-calculation.service';
import { PayrollService } from './payroll.service';

@Module({
  imports: [PrismaModule, PayrollRulesModule],
  controllers: [PayrollController],
  providers: [PayrollService, PayrollCalculationService],
  exports: [PayrollService],
})
export class PayrollModule {}
