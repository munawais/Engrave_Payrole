import { Module } from '@nestjs/common';
import { PayPeriodHoursController } from './pay-period-hours.controller';
import { PayPeriodHoursService } from './pay-period-hours.service';
@Module({ controllers: [PayPeriodHoursController], providers: [PayPeriodHoursService] })
export class PayPeriodHoursModule {}
