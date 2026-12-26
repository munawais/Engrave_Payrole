import { PartialType } from '@nestjs/mapped-types';
import { CreatePayPeriodHoursDto } from './create-pay-period-hours.dto';
export class UpdatePayPeriodHoursDto extends PartialType(CreatePayPeriodHoursDto) {}
