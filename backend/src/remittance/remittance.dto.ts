import { IsUUID, IsDateString } from 'class-validator';
export class CreateRemittanceDto {
  @IsUUID() companyId: string;
  @IsDateString({ strict: true }) periodStart: string;
  @IsDateString({ strict: true }) periodEnd: string;
}
