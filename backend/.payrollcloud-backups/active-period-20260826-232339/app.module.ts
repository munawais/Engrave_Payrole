import { PayPeriodHoursModule } from './pay-period-hours/pay-period-hours.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { CompanyModule } from './company/company.module';
import { EmployeeModule } from './employee/employee.module';
import { TimeEntryModule } from './time-entry/time-entry.module';
import { PayrollModule } from './payroll/payroll.module';
import { T4Module } from './t4/t4.module';
import { ROEModule } from './roe/roe.module';
import { PayStubModule } from './pay-stub/pay-stub.module';
import { PrismaModule } from './prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    PrismaModule,
    AuthModule,
    CompanyModule,
    EmployeeModule,
    TimeEntryModule,
    PayPeriodHoursModule,
    PayrollModule,
    T4Module,
    ROEModule,
    PayStubModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
