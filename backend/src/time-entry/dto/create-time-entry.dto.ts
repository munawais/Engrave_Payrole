import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateTimeEntryDto {
  @IsUUID()
  employeeId: string;

  @IsDateString({ strict: true })
  workDate: string;

  @IsOptional()
  @IsString()
  startTime?: string;

  @IsOptional()
  @IsString()
  endTime?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  breakMinutes?: number;

  @IsNumber()
  @Min(0)
  @Max(24)
  regularHours: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  overtimeHours?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
