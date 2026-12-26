import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { Module } from '@nestjs/common';
import { validateEnvironment } from './config';
import { ConfigModule } from '@nestjs/config';

import { AppController } from './app.controller';
import { PrismaModule } from './prisma.module';
import { AuthModule } from './auth/auth.module';
import { CompanyModule } from './company/company.module';
import { CompanyMembershipModule } from './company-membership/company-membership.module';
import { EmployeeModule } from './employee/employee.module';
import { TimeEntryModule } from './time-entry/time-entry.module';
import { PayPeriodHoursModule } from './pay-period-hours/pay-period-hours.module';
import { CompanyPayPeriodModule } from './company-pay-period/company-pay-period.module';
import { PayrollModule } from './payroll/payroll.module';
import { T4Module } from './t4/t4.module';
import { ROEModule } from './roe/roe.module';
import { PayStubModule } from './pay-stub/pay-stub.module';
import { RemittanceModule } from './remittance/remittance.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }]),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuthModule,
    CompanyModule,
    CompanyMembershipModule,
    EmployeeModule,
    TimeEntryModule,
    PayPeriodHoursModule,
    CompanyPayPeriodModule,
    PayrollModule,
    T4Module,
    ROEModule,
    PayStubModule,
    RemittanceModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
