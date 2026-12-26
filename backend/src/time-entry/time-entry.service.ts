import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateTimeEntryDto } from './dto/create-time-entry.dto';
import { UpdateTimeEntryDto } from './dto/update-time-entry.dto';

import { PrismaService } from '../prisma.service';

@Injectable()
export class TimeEntryService {
  constructor(private readonly prisma: PrismaService) {}
  private async employeeForOrganization(organizationId: string, employeeId: string) {
    const employee = await this.prisma.employee.findUnique({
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
      return await this.prisma.timeEntry.create({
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

  async findAll(organizationId: string, employeeId?: string, companyIds: string[] = []) {
    if (employeeId) await this.employeeForOrganization(organizationId, employeeId);
    return this.prisma.timeEntry.findMany({
      where: employeeId
        ? { employeeId, employee: { company: { organizationId, id: { in: companyIds } } } }
        : { employee: { company: { organizationId, id: { in: companyIds } } } },
      include: { employee: true },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async findOne(organizationId: string, id: string) {
    const entry = await this.prisma.timeEntry.findUnique({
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
      return await this.prisma.timeEntry.update({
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
    return this.prisma.timeEntry.update({
      where: { id },
      data: { status: 'APPROVED', rejectedReason: null, approvedAt: new Date() },
      include: { employee: true },
    });
  }

  async reject(organizationId: string, id: string, reason?: string) {
    await this.findOne(organizationId, id);
    return this.prisma.timeEntry.update({
      where: { id },
      data: { status: 'REJECTED', rejectedReason: reason || 'Rejected by administrator', approvedAt: null },
      include: { employee: true },
    });
  }

  async remove(organizationId: string, id: string) {
    await this.findOne(organizationId, id);
    return this.prisma.timeEntry.delete({ where: { id } });
  }
}
