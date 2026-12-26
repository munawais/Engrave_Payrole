import { Transform } from 'class-transformer';
import { IsByteLength, IsEmail, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class UpdateProfileDto {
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

  @ValidateIf((_,value)=>value!==undefined && value!==null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth?: string | null;

  @Transform(({value})=>typeof value==='string'?value.trim()||null:value)
  @ValidateIf((_,value)=>value!==undefined && value!==null)
  @IsString() @MaxLength(32) @Matches(/^\+?[0-9 ().-]+$/)
  contactNumber?: string | null;

  @ValidateIf((_,value)=>value!==undefined)
  @IsString() @MinLength(1) @IsByteLength(1,72) @MaxLength(72)
  currentPassword?: string;
}
