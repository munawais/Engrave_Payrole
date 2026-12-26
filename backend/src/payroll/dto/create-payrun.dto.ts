import {
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export enum PayFrequencyDto {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  BI_WEEKLY = 'BI_WEEKLY',
  SEMI_MONTHLY = 'SEMI_MONTHLY',
  MONTHLY = 'MONTHLY',
}

export class CreatePayRunDto {
  @IsUUID()
  companyId: string;

  @IsString()
  name: string;

  @IsDateString({ strict: true })
  payPeriodStart: string;

  @IsDateString({ strict: true })
  payPeriodEnd: string;

  @IsDateString({ strict: true })
  payDate: string;

  @IsEnum(PayFrequencyDto)
  frequency: PayFrequencyDto;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  employeeIds?: string[];
}