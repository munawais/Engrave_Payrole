import { PaymentDto } from '../payment.dto';
import {
  BadRequestException,
  ForbiddenException,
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
  async findAll(@Request() req: any, @Query('companyId') companyId?: string, @Query('includeSamples') includeSamples?: string) {
    if (!companyId) {
      throw new BadRequestException('companyId query parameter is required');
    }

    if (includeSamples !== undefined && !['true', 'false'].includes(includeSamples)) throw new BadRequestException('includeSamples must be true or false');
    const runs = await this.payrollService.findAll(req.user.organizationId, companyId, includeSamples === 'true');
    return runs.map(run => this.visibleRun(req, run));
  }

  @Get(':id')
  async findOne(@Request() req: any, @Param('id') id: string) {
    const run = await this.payrollService.findOne(req.user.organizationId, id);
    if (!req.user.payslipCompanyIds.includes(run.companyId) && ['FINALIZED', 'PAID'].includes(run.status)) throw new ForbiddenException('Ask your workspace admin for payslip access');
    return run;
  }

  @Post(':id/calculate')
  calculate(@Request() req: any, @Param('id') id: string) {
    return this.payrollService.calculate(id, req.user.organizationId);
  }

@Post(':id/finalize')
async finalize(@Request() req: any, @Param('id') id: string) {
return this.visibleRun(req, await this.payrollService.finalize(id, req.user.id, req.user.organizationId));
}
@Post(':id/mark-paid')
async markPaid(@Request() req: any, @Param('id') id: string, @Body() body: PaymentDto) {
return this.visibleRun(req, await this.payrollService.markPaid(id, body, req.user.id, req.user.organizationId));
}
private visibleRun(req, run) {
  return ['FINALIZED', 'PAID', 'SAMPLE'].includes(run.status) && !req.user.payslipCompanyIds.includes(run.companyId) ? { ...run, lines: [], payslipsRestricted: true } : run;
}
}
