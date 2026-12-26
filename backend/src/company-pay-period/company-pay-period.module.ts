import { Module } from "@nestjs/common";
import { CompanyPayPeriodController } from "./company-pay-period.controller";
import { CompanyPayPeriodService } from "./company-pay-period.service";

@Module({
  controllers: [CompanyPayPeriodController],
  providers: [CompanyPayPeriodService],
  exports: [CompanyPayPeriodService],
})
export class CompanyPayPeriodModule {}