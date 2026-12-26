import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ROEService } from './roe.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('roe')
@UseGuards(JwtAuthGuard)
export class ROEController {
  constructor(private readonly roeService: ROEService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  createROE(
    @Request() req,
    @Body() body: { employeeId: string; reasonForLeaving: string; interruptionDate: string },
  ) {
    if (!body.employeeId || !body.reasonForLeaving || !body.interruptionDate) {
      throw new BadRequestException('Missing required fields');
    }
    return this.roeService.createROE(
      body.employeeId,
      body.reasonForLeaving,
      body.interruptionDate,
      req.user.organizationId,
    );
  }

  @Get(':id')
  getROE(@Request() req, @Param('id') id: string) {
    return this.roeService.getROE(id, req.user.organizationId);
  }

  @Get('company/:companyId')
  getROEsByCompany(@Request() req, @Param('companyId') companyId: string) {
    return this.roeService.getROEsByCompany(companyId, req.user.organizationId);
  }

  @Get(':id/xml')
  getROEXml(@Request() req, @Param('id') id: string) {
    return this.roeService.getROE(id, req.user.organizationId).then((roe) => ({
      xml: this.roeService.generateServiceCanadaXml(roe),
    }));
  }
}