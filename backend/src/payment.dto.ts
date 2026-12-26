import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
export class PaymentDto {
  @IsOptional() @IsDateString({ strict: true })
  paymentDate?: string;
  @IsString() @IsIn(['DIRECT_DEPOSIT', 'CHEQUE', 'EFT', 'BANK_TRANSFER', 'CASH', 'OTHER', 'TEST'])
  paymentMethod: string;
  @IsOptional() @IsString() @MaxLength(200)
  paymentReference?: string;
}
