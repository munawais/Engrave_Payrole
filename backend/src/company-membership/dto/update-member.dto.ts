import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { CompanyRole } from '@prisma/client';
export class UpdateMemberDto {
  @ValidateIf((_,value)=>value!==undefined) @IsBoolean()
  canViewPayslips?: boolean;
  @ValidateIf((_,value)=>value!==undefined) @IsEnum(CompanyRole)
  role?: CompanyRole;
  @ValidateIf((_,value)=>value!==undefined) @IsBoolean()
  isActive?: boolean;
  @ValidateIf((_,value)=>value!==undefined) @IsBoolean()
  userIsActive?: boolean;
  @ValidateIf((_,value)=>value!==undefined)
  @Transform(({value})=>typeof value==='string'?value.trim():value)
  @IsString() @Matches(/\S/) @MaxLength(100)
  firstName?: string;
  @ValidateIf((_,value)=>value!==undefined)
  @Transform(({value})=>typeof value==='string'?value.trim():value)
  @IsString() @Matches(/\S/) @MaxLength(100)
  lastName?: string;
  @ValidateIf((_,value)=>value!==undefined)
  @Transform(({value})=>typeof value==='string'?value.trim().toLowerCase():value)
  @IsEmail() @MaxLength(254)
  email?: string;
}
