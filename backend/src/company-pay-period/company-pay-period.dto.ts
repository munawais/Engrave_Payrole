import { IsDateString, IsEnum, IsString } from "class-validator";
import { PayFrequency } from "@prisma/client";

export class SaveCompanyPayPeriodDto {
  @IsString()
  companyId: string;

  @IsDateString({ strict: true })
  startDate: string;

  @IsDateString({ strict: true })
  endDate: string;

  @IsDateString({ strict: true })
  payDate: string;

  @IsEnum(PayFrequency)
  frequency: PayFrequency;
}