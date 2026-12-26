import { IsUUID, IsDateString, IsIn } from 'class-validator';
export class CreateRoeDto {
  @IsUUID() employeeId: string;
  @IsIn(['A00','A01','B00','D00','E00','E05','F00','G00','G07','H00','J00','K00','M00','P00','Z00']) reasonForLeaving: string;
  @IsDateString({ strict: true }) interruptionDate: string;
}
