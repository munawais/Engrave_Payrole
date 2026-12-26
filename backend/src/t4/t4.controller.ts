import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { T4Service } from './t4.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('t4')
@UseGuards(JwtAuthGuard)
export class T4Controller {
  constructor(private readonly t4Service: T4Service) {}

  @Post('generate/:companyId/:year')
  @HttpCode(HttpStatus.CREATED)
  generateT4Slips(
    @Request() req,
    @Param('companyId') companyId: string,
    @Param('year') year: string,
  ) {
    const yearNum = parseInt(year, 10);
    if (!/^\d{4}$/.test(year) || isNaN(yearNum) || yearNum < 2000 || yearNum > 2100) {
      throw new BadRequestException('Invalid year');
    }
    return this.t4Service.generateT4Slips(companyId, yearNum, req.user.organizationId);
  }

  @Get(':id')
  getT4Slip(@Request() req, @Param('id') id: string) {
    return this.t4Service.getT4Slip(id, req.user.organizationId);
  }

  @Get('company/:companyId/:year')
  getT4SlipsByCompany(
    @Request() req,
    @Param('companyId') companyId: string,
    @Param('year') year: string,
  ) {
    const yearNum = parseInt(year, 10);
    if (!/^\d{4}$/.test(year) || isNaN(yearNum) || yearNum < 2000 || yearNum > 2100) {
      throw new BadRequestException('Invalid year');
    }
    return this.t4Service.getT4SlipsByCompany(companyId, yearNum, req.user.organizationId);
  }

  @Get(':id/xml')
  getT4Xml(@Request() req, @Param('id') id: string) {
    return this.t4Service.getT4Slip(id, req.user.organizationId).then((t4Slip) => ({
      xml: this.t4Service.generateCRAXml(t4Slip),
    }));
  }
}