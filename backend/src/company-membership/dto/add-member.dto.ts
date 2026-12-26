import { IsBoolean, IsOptional, IsByteLength, IsEmail, IsIn, IsNotEmpty, IsString, MinLength } from 'class-validator';

const COMPANY_ROLES = [
  'OWNER',
  'PAYROLL_SUPERVISOR',
  'ACCOUNTS_MANAGER',
  'PAYROLL_CLERK',
  'ACCOUNTANT',
  'HR_MANAGER',
  'AUDITOR',
] as const;

export type CompanyRoleValue = (typeof COMPANY_ROLES)[number];

export class AddMemberDto {
  @IsOptional() @IsBoolean()
  canViewPayslips?: boolean;

  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  lastName!: string;

  @IsEmail()
  email!: string;

  @IsIn(COMPANY_ROLES)
  role!: CompanyRoleValue;

  @IsString()
  @MinLength(12)
  @IsByteLength(12, 72)
  temporaryPassword!: string;
}
