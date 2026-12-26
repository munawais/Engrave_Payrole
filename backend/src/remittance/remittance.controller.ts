import { PaymentDto } from '../payment.dto';
import { CreateRemittanceDto } from './remittance.dto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RemittanceService } from './remittance.service';

@Controller('remittances')
@UseGuards(JwtAuthGuard)
export class RemittanceController {
  constructor(private readonly remittanceService: RemittanceService) {}

  @Get('preview')
  preview(
    @Request() req: any,
    @Query('companyId') companyId?: string,
    @Query('periodStart') periodStart?: string,
    @Query('periodEnd') periodEnd?: string,
  ) {
    if (!companyId || !periodStart || !periodEnd) {
      throw new BadRequestException(
        'companyId, periodStart, and periodEnd are required.',
      );
    }

    return this.remittanceService.preview(
      companyId,
      periodStart,
      periodEnd,
      req.user.organizationId,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Request() req: any,
    @Body()
    body: CreateRemittanceDto,
  ) {
    if (!body.companyId || !body.periodStart || !body.periodEnd) {
      throw new BadRequestException(
        'companyId, periodStart, and periodEnd are required.',
      );
    }

    return this.remittanceService.create(
      body.companyId,
      body.periodStart,
      body.periodEnd,
      req.user.organizationId,
    );
  }

  @Get('company/:companyId')
  findByCompany(@Request() req: any, @Param('companyId') companyId: string) {
    return this.remittanceService.findByCompany(
      companyId,
      req.user.organizationId,
    );
  }

  @Get(':id')
  findOne(@Request() req: any, @Param('id') id: string) {
    return this.remittanceService.findOne(id, req.user.organizationId);
  }

  @Patch(':id/mark-paid')
  markPaid(
    @Request() req: any,
    @Param('id') id: string,
    @Body()
    body: PaymentDto,
  ) {
    return this.remittanceService.markPaid(
      id,
      body,
      req.user.id,
      req.user.organizationId,
    );
  }
}
