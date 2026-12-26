import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PayPeriodHoursService } from './pay-period-hours.service';
import { CreatePayPeriodHoursDto } from './dto/create-pay-period-hours.dto';
import { UpdatePayPeriodHoursDto } from './dto/update-pay-period-hours.dto';

@Controller('pay-period-hours')
@UseGuards(JwtAuthGuard)
export class PayPeriodHoursController {
  constructor(private readonly service: PayPeriodHoursService) {}

  @Post()
  create(@Request() req, @Body() dto: CreatePayPeriodHoursDto) {
    return this.service.create(req.user.organizationId, dto);
  }

  @Get()
  findAll(@Request() req, @Query('employeeId') employeeId?: string) {
    return this.service.findAll(req.user.organizationId, employeeId, req.query.companyId ? [req.query.companyId] : req.user.companyIds);
  }

  @Patch(':id')
  update(@Request() req, @Param('id') id: string, @Body() dto: UpdatePayPeriodHoursDto) {
    return this.service.update(req.user.organizationId, id, dto);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(req.user.organizationId, id);
  }
}
