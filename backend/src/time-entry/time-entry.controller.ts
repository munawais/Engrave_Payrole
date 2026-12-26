import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TimeEntryService } from './time-entry.service';
import { CreateTimeEntryDto } from './dto/create-time-entry.dto';
import { UpdateTimeEntryDto } from './dto/update-time-entry.dto';

@Controller('time-entries')
@UseGuards(JwtAuthGuard)
export class TimeEntryController {
  constructor(private readonly timeEntryService: TimeEntryService) {}

  @Post()
  create(@Request() req, @Body() dto: CreateTimeEntryDto) {
    return this.timeEntryService.create(req.user.organizationId, dto);
  }

  @Get()
  findAll(@Request() req, @Query('employeeId') employeeId?: string) {
    return this.timeEntryService.findAll(req.user.organizationId, employeeId, req.query.companyId ? [req.query.companyId] : req.user.companyIds);
  }

  @Get(':id')
  findOne(@Request() req, @Param('id') id: string) {
    return this.timeEntryService.findOne(req.user.organizationId, id);
  }

  @Patch(':id')
  update(@Request() req, @Param('id') id: string, @Body() dto: UpdateTimeEntryDto) {
    return this.timeEntryService.update(req.user.organizationId, id, dto);
  }

  @Post(':id/approve')
  approve(@Request() req, @Param('id') id: string) {
    return this.timeEntryService.approve(req.user.organizationId, id);
  }

  @Post(':id/reject')
  reject(@Request() req, @Param('id') id: string, @Body('reason') reason?: string) {
    return this.timeEntryService.reject(req.user.organizationId, id, reason);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.timeEntryService.remove(req.user.organizationId, id);
  }
}
