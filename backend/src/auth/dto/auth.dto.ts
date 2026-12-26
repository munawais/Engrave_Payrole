import { Transform } from 'class-transformer';
import { IsByteLength, IsEmail, IsString, MinLength, MaxLength, Matches } from 'class-validator';

export class RegisterDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254)
  email: string;
  @IsString() @MinLength(12) @IsByteLength(12, 72) @MaxLength(72)
  password: string;
  @IsString() @Matches(/\S/) @MaxLength(100)
  firstName: string;
  @IsString() @Matches(/\S/) @MaxLength(100)
  lastName: string;
  @IsString() @Matches(/\S/) @MaxLength(200)
  organizationName: string;
}
export class LoginDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254)
  email: string;
  @IsString() @MinLength(1) @IsByteLength(1, 72) @MaxLength(72)
  password: string;
}
export class ChangePasswordDto {
  @IsString() @MinLength(1) @IsByteLength(1, 72) @MaxLength(72)
  currentPassword: string;
  @IsString() @MinLength(12) @IsByteLength(12, 72) @MaxLength(72)
  newPassword: string;
}
