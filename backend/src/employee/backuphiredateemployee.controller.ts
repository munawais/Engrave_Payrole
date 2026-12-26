import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { EmployeeService } from './employee.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('employees')
@UseGuards(JwtAuthGuard)
export class EmployeeController {
  constructor(private readonly employeeService: EmployeeService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Request() req, @Body() dto: CreateEmployeeDto) {
    return this.employeeService.create(req.user.organizationId, dto);
  }

  @Get()
  findAllByCompany(
    @Request() req,
    @Query('companyId') companyId: string,
  ) {
    if (!companyId) {
      throw new BadRequestException('companyId query parameter is required');
    }

    return this.employeeService.findAllByCompanyIncludingInactive(
      req.user.organizationId,
      companyId,
    );
  }

  @Get(':id')
  findOne(@Request() req, @Param('id') id: string) {
    return this.employeeService.findOne(req.user.organizationId, id);
  }

  @Patch(':id')
  update(
    @Request() req,
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employeeService.update(req.user.organizationId, id, dto);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.employeeService.remove(req.user.organizationId, id);
  }
}
