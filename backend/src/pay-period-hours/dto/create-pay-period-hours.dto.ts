import { IsDateString, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class CreatePayPeriodHoursDto {
  @IsUUID()
  employeeId: string;

  @IsDateString({ strict: true })
  payPeriodStart: string;

  @IsDateString({ strict: true })
  payPeriodEnd: string;

  @IsNumber()
  @Min(0)
  @Max(744)
  regularHours: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(744)
  overtimeHours?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
