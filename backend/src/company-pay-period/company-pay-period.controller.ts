import { Body, Controller, Get, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SaveCompanyPayPeriodDto } from './company-pay-period.dto';
import { CompanyPayPeriodService } from './company-pay-period.service';

@Controller('company-pay-periods')
@UseGuards(JwtAuthGuard)
export class CompanyPayPeriodController {
  constructor(private readonly service: CompanyPayPeriodService) {}
  @Get('active')
  async getActive(@Query('companyId') companyId: string, @Req() req: any, @Res() res: Response) {
    return res.json(await this.service.getActive(companyId, req.user.organizationId));
  }
  @Post()
  save(@Body() dto: SaveCompanyPayPeriodDto, @Req() req: any) {
    return this.service.save(dto, req.user.organizationId);
  }
}
