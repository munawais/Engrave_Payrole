import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma.module';
import { PayrollModule } from './payroll/payroll.module';

@Module({
  imports: [PrismaModule, PayrollModule],
})
export class AppModule {}
