import { Transform } from 'class-transformer';
import { IsBoolean, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export class UpdateWorkspaceDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(200)
  name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class DeleteWorkspaceDto {
  @IsString() @Matches(/\S/) @MaxLength(200)
  confirmationName: string;
}
