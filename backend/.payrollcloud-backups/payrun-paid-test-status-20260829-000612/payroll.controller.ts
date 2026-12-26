import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { PayrollService } from './payroll.service';
import { CreatePayRunDto } from './dto/create-payrun.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('pay-runs')
@UseGuards(JwtAuthGuard)
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Request() req: any, @Body() dto: CreatePayRunDto) {
    return this.payrollService.create(
      dto,
      req.user.id,
      req.user.organizationId,
    );
  }

  @Get()
  findAll(@Request() req: any, @Query('companyId') companyId?: string) {
    if (!companyId) {
      throw new BadRequestException('companyId query parameter is required');
    }

    return this.payrollService.findAll(req.user.organizationId);
  }

  @Get(':id')
  findOne(@Request() req: any, @Param('id') id: string) {
    return this.payrollService.findOne(req.user.organizationId, id);
  }

  @Post(':id/calculate')
  calculate(@Request() req: any, @Param('id') id: string) {
    return this.payrollService.calculate(id, req.user.organizationId);
  }

@Post(':id/finalize')
finalize(@Request() req: any, @Param('id') id: string) {
return this.payrollService.finalize(id, req.user.id, req.user.organizationId);
}}
