import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreatePayPeriodHoursDto } from './dto/create-pay-period-hours.dto';
import { UpdatePayPeriodHoursDto } from './dto/update-pay-period-hours.dto';

import { PrismaService } from '../prisma.service';

@Injectable()
export class PayPeriodHoursService {
  constructor(private readonly prisma: PrismaService) {}
  private async employee(organizationId: string, employeeId: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId }, include: { company: true } });
    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this employee');
    if (!employee.isActive) throw new ForbiddenException('Employee is inactive');
    return employee;
  }

  private validateDates(start: Date, end: Date) {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException('Pay period dates are invalid');
    if (end < start) throw new BadRequestException('Pay period end cannot be before the start');
  }

  private validateTotal(start: Date, end: Date, regular: number, overtime: number) {
    if (![regular, overtime].every(n => Number.isFinite(n) && n >= 0) || regular + overtime > ((end.getTime() - start.getTime()) / 86400000 + 1) * 24) throw new BadRequestException('Total hours exceed the available time in this pay period');
  }

  async create(organizationId: string, dto: CreatePayPeriodHoursDto) {
    await this.employee(organizationId, dto.employeeId);
    const start = new Date(dto.payPeriodStart);
    const end = new Date(dto.payPeriodEnd);
    this.validateDates(start, end);
    this.validateTotal(start, end, Number(dto.regularHours), Number(dto.overtimeHours ?? 0));
    try {
      return await this.prisma.payPeriodHours.create({
        data: { employeeId: dto.employeeId, payPeriodStart: start, payPeriodEnd: end, regularHours: Number(dto.regularHours), overtimeHours: Number(dto.overtimeHours ?? 0), notes: dto.notes },
        include: { employee: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Total hours already exist for this employee and pay period');
      throw error;
    }
  }

  async findAll(organizationId: string, employeeId?: string, companyIds: string[] = []) {
    return this.prisma.payPeriodHours.findMany({
      where: employeeId ? { employeeId, employee: { company: { organizationId, id: { in: companyIds } } } } : { employee: { company: { organizationId, id: { in: companyIds } } } },
      include: { employee: true },
      orderBy: [{ payPeriodStart: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async update(organizationId: string, id: string, dto: UpdatePayPeriodHoursDto) {
    const existing = await this.prisma.payPeriodHours.findUnique({ where: { id }, include: { employee: { include: { company: true } } } });
    if (!existing) throw new NotFoundException('Pay-period hours not found');
    if (existing.employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to these hours');
    const employeeId = dto.employeeId || existing.employeeId;
    await this.employee(organizationId, employeeId);
    const start = dto.payPeriodStart ? new Date(dto.payPeriodStart) : existing.payPeriodStart;
    const end = dto.payPeriodEnd ? new Date(dto.payPeriodEnd) : existing.payPeriodEnd;
    this.validateDates(start, end);
    this.validateTotal(start, end, Number(dto.regularHours ?? existing.regularHours), Number(dto.overtimeHours ?? existing.overtimeHours));
    return this.prisma.payPeriodHours.update({
      where: { id },
      data: { employeeId, payPeriodStart: start, payPeriodEnd: end, regularHours: dto.regularHours === undefined ? existing.regularHours : Number(dto.regularHours), overtimeHours: dto.overtimeHours === undefined ? existing.overtimeHours : Number(dto.overtimeHours), notes: dto.notes === undefined ? existing.notes : dto.notes },
      include: { employee: true },
    });
  }

  async remove(organizationId: string, id: string) {
    const existing = await this.prisma.payPeriodHours.findUnique({ where: { id }, include: { employee: { include: { company: true } } } });
    if (!existing) throw new NotFoundException('Pay-period hours not found');
    if (existing.employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to these hours');
    return this.prisma.payPeriodHours.delete({ where: { id } });
  }
}
