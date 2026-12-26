import { IsByteLength, IsEmail, IsString, IsUUID, MinLength } from 'class-validator';
export class EmployeeAccessDto {
  @IsUUID() employeeId!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(12) @IsByteLength(12,72) temporaryPassword!: string;
}
