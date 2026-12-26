import { IsIn } from 'class-validator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { CompanyService } from './company.service';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/company.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

class UpdateRemittanceFrequencyBody {
  @IsIn(['MONTHLY', 'QUARTERLY'])
  remittanceFrequency: 'MONTHLY' | 'QUARTERLY';
}

@Controller('companies')
@UseGuards(JwtAuthGuard)
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Request() req, @Body() dto: CreateCompanyDto) {
    return this.companyService.create(req.user.organizationId, dto, req.user.id);
  }

  @Get()
  findAll(@Request() req) {
    return this.companyService.findAll(req.user.organizationId, req.user.id);
  }

  @Get(':id')
  findOne(@Request() req, @Param('id') id: string) {
    return this.companyService.findOne(req.user.organizationId, id, req.user.id);
  }

  @Patch(':id/remittance-frequency')
  updateRemittanceFrequency(
    @Request() req,
    @Param('id') id: string,
    @Body() body: UpdateRemittanceFrequencyBody,
  ) {
    return this.companyService.updateRemittanceFrequency(
      req.user.organizationId,
      id,
      body.remittanceFrequency,
      req.user.id,
    );
  }

  @Patch(':id')
  update(@Request() req, @Param('id') id: string, @Body() dto: UpdateCompanyDto) {
    return this.companyService.update(req.user.organizationId, id, dto, req.user.id);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.companyService.remove(req.user.organizationId, id, req.user.id);
  }
}