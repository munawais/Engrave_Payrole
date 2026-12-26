import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString, MaxLength, ValidateIf, Min, Max, Matches, IsIn,
} from 'class-validator';

export enum PayType {
  SALARY = 'SALARY',
  HOURLY = 'HOURLY',
  COMMISSION = 'COMMISSION',
  MIXED = 'MIXED',
}

export enum PayFrequency {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  BI_WEEKLY = 'BI_WEEKLY',
  SEMI_MONTHLY = 'SEMI_MONTHLY',
  MONTHLY = 'MONTHLY',
}

export class CreateEmployeeDto {
  @IsString()
  @IsNotEmpty()
  companyId: string;

    @IsString()
  @ValidateIf((_, value) => value !== undefined)
  employeeNumber?: string;

  @Matches(/^\d{9}$/)
  @IsString()
  @IsNotEmpty()
  sin: string;

  @IsString()
  @IsNotEmpty()
  firstName: string;

  @IsString()
  @IsNotEmpty()
  lastName: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsIn(['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'])
  @IsString()
  @IsNotEmpty()
  province: string;

  @IsDateString({ strict: true })
  hireDate: string;

  @IsEnum(PayType)
  payType: PayType;

  @IsEnum(PayFrequency)
  payFrequency: PayFrequency;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  salaryRate?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  hourlyRate?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  commissionRate?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  vacationPercent?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  td1Federal?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  td1Provincial?: number;
}

export class UpdateEmployeeDto {
  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  employeeNumber?: string;

  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  sin?: string;

  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  @Matches(/\S/) @MaxLength(100)
  firstName?: string;

  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  @Matches(/\S/) @MaxLength(100)
  lastName?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'])
  province?: string;

  @IsDateString({ strict: true })
  @ValidateIf((_, value) => value !== undefined)
  hireDate?: string;

  @IsDateString({ strict: true })
  @IsOptional()
  terminationDate?: string;

  @IsString()
  @IsOptional()
  terminationReason?: string;

  @IsEnum(PayType)
  @ValidateIf((_, value) => value !== undefined)
  payType?: PayType;

  @IsEnum(PayFrequency)
  @ValidateIf((_, value) => value !== undefined)
  payFrequency?: PayFrequency;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  salaryRate?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  hourlyRate?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  commissionRate?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  vacationPercent?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  td1Federal?: number;

  @Min(0)
  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  td1Provincial?: number;

  @IsBoolean()
  @ValidateIf((_, value) => value !== undefined)
  isActive?: boolean;
}

