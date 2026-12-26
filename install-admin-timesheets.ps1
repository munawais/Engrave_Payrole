$ErrorActionPreference = "Stop"

$root = "C:\payroll-saas\backend"
$schema = Join-Path $root "prisma\schema.prisma"
$timeEntry = Join-Path $root "src\time-entry"

if (!(Test-Path $schema)) { throw "Prisma schema not found: $schema" }
if (!(Test-Path $timeEntry)) { throw "Time-entry folder not found: $timeEntry" }

Copy-Item $schema "$schema.backup-before-timesheets" -Force

$schemaText = Get-Content $schema -Raw
$newModel = @'
model TimeEntry {
  id              String          @id @default(uuid())
  employeeId      String
  workDate        DateTime
  startTime       String?
  endTime         String?
  breakMinutes    Int             @default(0)
  regularHours    Decimal         @default(0) @db.Decimal(5, 2)
  overtimeHours   Decimal         @default(0) @db.Decimal(5, 2)
  notes           String?
  entrySource     EntrySource     @default(ADMIN)
  status          TimeEntryStatus @default(APPROVED)
  rejectedReason  String?
  approvedAt      DateTime?
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  employee        Employee        @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@unique([employeeId, workDate])
  @@index([employeeId])
  @@index([status])
  @@index([workDate])
}
'@

$pattern = '(?s)model TimeEntry \{.*?\r?\n\}\r?\n\r?\nmodel PayRun \{'
if ($schemaText -notmatch $pattern) { throw "Could not locate the existing TimeEntry model in schema.prisma" }
$schemaText = [regex]::Replace($schemaText, $pattern, ($newModel + "`r`nmodel PayRun {"), 1)

if ($schemaText -notmatch 'enum EntrySource') {
  $schemaText += @'

enum EntrySource {
  ADMIN
  EMPLOYEE
}

enum TimeEntryStatus {
  PENDING
  APPROVED
  REJECTED
}
'@
}

Set-Content $schema $schemaText -Encoding UTF8

@'
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateTimeEntryDto {
  @IsUUID()
  employeeId: string;

  @IsDateString()
  workDate: string;

  @IsOptional()
  @IsString()
  startTime?: string;

  @IsOptional()
  @IsString()
  endTime?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  breakMinutes?: number;

  @IsNumber()
  @Min(0)
  @Max(24)
  regularHours: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  overtimeHours?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
'@ | Set-Content (Join-Path $timeEntry "dto\create-time-entry.dto.ts") -Encoding UTF8

@'
import { PartialType } from '@nestjs/mapped-types';
import { CreateTimeEntryDto } from './create-time-entry.dto';

export class UpdateTimeEntryDto extends PartialType(CreateTimeEntryDto) {}
'@ | Set-Content (Join-Path $timeEntry "dto\update-time-entry.dto.ts") -Encoding UTF8

@'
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
    return this.timeEntryService.findAll(req.user.organizationId, employeeId);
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
'@ | Set-Content (Join-Path $timeEntry "time-entry.controller.ts") -Encoding UTF8

@'
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { CreateTimeEntryDto } from './dto/create-time-entry.dto';
import { UpdateTimeEntryDto } from './dto/update-time-entry.dto';

const prisma = new PrismaClient();

@Injectable()
export class TimeEntryService {
  private async employeeForOrganization(organizationId: string, employeeId: string) {
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: { company: true },
    });

    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this employee');
    }
    if (!employee.isActive) throw new BadRequestException('Employee is inactive');
    return employee;
  }

  private validateHours(regularHours: number, overtimeHours: number) {
    if (!Number.isFinite(regularHours) || !Number.isFinite(overtimeHours)) {
      throw new BadRequestException('Hours must be valid numbers');
    }
    if (regularHours < 0 || overtimeHours < 0 || regularHours > 24 || overtimeHours > 24) {
      throw new BadRequestException('Each type of hours must be between 0 and 24');
    }
    if (regularHours + overtimeHours > 24) {
      throw new BadRequestException('Combined hours cannot exceed 24 per day');
    }
  }

  private validateDate(workDate: Date, hireDate: Date) {
    if (Number.isNaN(workDate.getTime())) throw new BadRequestException('Work date is invalid');
    if (workDate < hireDate) throw new BadRequestException('Work date cannot be before hire date');
  }

  async create(organizationId: string, dto: CreateTimeEntryDto) {
    const employee = await this.employeeForOrganization(organizationId, dto.employeeId);
    const workDate = new Date(dto.workDate);
    const regularHours = Number(dto.regularHours);
    const overtimeHours = Number(dto.overtimeHours ?? 0);
    const breakMinutes = Number(dto.breakMinutes ?? 0);

    this.validateDate(workDate, employee.hireDate);
    this.validateHours(regularHours, overtimeHours);
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 1440) {
      throw new BadRequestException('Break minutes must be between 0 and 1440');
    }

    try {
      return await prisma.timeEntry.create({
        data: {
          employeeId: dto.employeeId,
          workDate,
          startTime: dto.startTime,
          endTime: dto.endTime,
          breakMinutes,
          regularHours,
          overtimeHours,
          notes: dto.notes,
          entrySource: 'ADMIN',
          status: 'APPROVED',
          approvedAt: new Date(),
        },
        include: { employee: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A time entry already exists for this employee and work date');
      }
      throw error;
    }
  }

  async findAll(organizationId: string, employeeId?: string) {
    if (employeeId) await this.employeeForOrganization(organizationId, employeeId);
    return prisma.timeEntry.findMany({
      where: employeeId
        ? { employeeId, employee: { company: { organizationId } } }
        : { employee: { company: { organizationId } } },
      include: { employee: true },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async findOne(organizationId: string, id: string) {
    const entry = await prisma.timeEntry.findUnique({
      where: { id },
      include: { employee: { include: { company: true } } },
    });
    if (!entry) throw new NotFoundException('Time entry not found');
    if (entry.employee.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this time entry');
    }
    return entry;
  }

  async update(organizationId: string, id: string, dto: UpdateTimeEntryDto) {
    const existing = await this.findOne(organizationId, id);
    const employeeId = dto.employeeId || existing.employeeId;
    const employee = await this.employeeForOrganization(organizationId, employeeId);
    const workDate = dto.workDate ? new Date(dto.workDate) : existing.workDate;
    const regularHours = dto.regularHours !== undefined ? Number(dto.regularHours) : Number(existing.regularHours);
    const overtimeHours = dto.overtimeHours !== undefined ? Number(dto.overtimeHours) : Number(existing.overtimeHours);
    const breakMinutes = dto.breakMinutes !== undefined ? Number(dto.breakMinutes) : existing.breakMinutes;

    this.validateDate(workDate, employee.hireDate);
    this.validateHours(regularHours, overtimeHours);
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 1440) {
      throw new BadRequestException('Break minutes must be between 0 and 1440');
    }

    try {
      return await prisma.timeEntry.update({
        where: { id },
        data: {
          employeeId,
          workDate,
          startTime: dto.startTime !== undefined ? dto.startTime : existing.startTime,
          endTime: dto.endTime !== undefined ? dto.endTime : existing.endTime,
          breakMinutes,
          regularHours,
          overtimeHours,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
        },
        include: { employee: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A time entry already exists for this employee and work date');
      }
      throw error;
    }
  }

  async approve(organizationId: string, id: string) {
    await this.findOne(organizationId, id);
    return prisma.timeEntry.update({
      where: { id },
      data: { status: 'APPROVED', rejectedReason: null, approvedAt: new Date() },
      include: { employee: true },
    });
  }

  async reject(organizationId: string, id: string, reason?: string) {
    await this.findOne(organizationId, id);
    return prisma.timeEntry.update({
      where: { id },
      data: { status: 'REJECTED', rejectedReason: reason || 'Rejected by administrator', approvedAt: null },
      include: { employee: true },
    });
  }

  async remove(organizationId: string, id: string) {
    await this.findOne(organizationId, id);
    return prisma.timeEntry.delete({ where: { id } });
  }
}
'@ | Set-Content (Join-Path $timeEntry "time-entry.service.ts") -Encoding UTF8

Push-Location $root
npx prisma format
npx prisma generate
npx prisma migrate dev --name add_employee_timesheet_fields
Pop-Location

Write-Host "Admin timesheet backend installed successfully."
Write-Host "Backup created: $schema.backup-before-timesheets"
