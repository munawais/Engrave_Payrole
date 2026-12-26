import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmployeeAccessDto } from './dto/employee-access.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { CompanyMembershipService } from './company-membership.service';

@Controller('companies/:companyId/members')
@UseGuards(JwtAuthGuard)
export class CompanyMembershipController {
  constructor(
    private readonly membershipService: CompanyMembershipService,
  ) {}

  @Get()
  listMembers(
    @Request() req: any,
    @Param('companyId') companyId: string,
  ) {
    return this.membershipService.listMembers(
      companyId,
      req.user.organizationId,
      req.user.id,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  addMember(
    @Request() req: any,
    @Param('companyId') companyId: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.membershipService.addMember(
      companyId,
      req.user.organizationId,
      req.user.id,
      dto,
    );
  }

  @Get('employee-access')
  employeeAccess(@Request() req, @Param('companyId') companyId: string) {
    return this.membershipService.employeeAccess(companyId, req.user.organizationId, req.user.id);
  }

  @Post('employee-access')
  createEmployeeAccess(@Request() req, @Param('companyId') companyId: string, @Body() dto: EmployeeAccessDto) {
    return this.membershipService.createEmployeeAccess(companyId, req.user.organizationId, req.user.id, dto);
  }

  @Patch(':membershipId')
  updateMember(
    @Request() req: any,
    @Param('companyId') companyId: string,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.membershipService.updateMember(
      companyId,
      req.user.organizationId,
      req.user.id,
      membershipId,
      dto,
    );
  }
}
