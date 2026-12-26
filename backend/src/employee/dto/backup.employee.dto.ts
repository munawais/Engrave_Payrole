import { IsString, IsOptional, IsNotEmpty, IsEmail, IsEnum, IsNumber, IsDateString } from 'class-validator';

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
  @IsNotEmpty()
  employeeNumber: string;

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

  @IsString()
  @IsNotEmpty()
  province: string;

  @IsDateString()
  hireDate: string;

  @IsEnum(PayType)
  payType: PayType;

  @IsEnum(PayFrequency)
  payFrequency: PayFrequency;

  @IsNumber()
  @IsOptional()
  salaryRate?: number;

  @IsNumber()
  @IsOptional()
  hourlyRate?: number;

  @IsNumber()
  @IsOptional()
  commissionRate?: number;

  @IsNumber()
  @IsOptional()
  vacationPercent?: number;

  @IsNumber()
  @IsOptional()
  td1Federal?: number;

  @IsNumber()
  @IsOptional()
  td1Provincial?: number;
}

export class UpdateEmployeeDto {
  @IsString()
  @IsOptional()
  employeeNumber?: string;

  @IsString()
  @IsOptional()
  sin?: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  province?: string;

  @IsDateString()
  @IsOptional()
  hireDate?: string;

  @IsDateString()
  @IsOptional()
  terminationDate?: string;

  @IsEnum(PayType)
  @IsOptional()
  payType?: PayType;

  @IsEnum(PayFrequency)
  @IsOptional()
  payFrequency?: PayFrequency;

  @IsNumber()
  @IsOptional()
  salaryRate?: number;

  @IsNumber()
  @IsOptional()
  hourlyRate?: number;

  @IsNumber()
  @IsOptional()
  commissionRate?: number;

  @IsNumber()
  @IsOptional()
  vacationPercent?: number;

  @IsNumber()
  @IsOptional()
  td1Federal?: number;

  @IsNumber()
  @IsOptional()
  td1Provincial?: number;
}