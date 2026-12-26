import { parseDate } from '../date';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

import { PrismaService } from '../prisma.service';

@Injectable()
export class EmployeeService {
  constructor(private readonly prisma: PrismaService) {}
  private async verifyCompanyAccess(organizationId: string, companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');
    if (company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this company');
    return company;
  }

  private async generateEmployeeNumber(companyId: string): Promise<string> {
    const employees = await this.prisma.employee.findMany({ where: { companyId }, select: { employeeNumber: true } });
    const max = employees.reduce((value, employee) => {
      const match = /^EMP-([0-9]+)$/.exec(employee.employeeNumber);
      return match ? Math.max(value, Number(match[1])) : value;
    }, 0);
    return `EMP-${String(max + 1).padStart(4, '0')}`;
  }

  private validateEmployee(data: { sin: string; hireDate: Date; terminationDate?: Date | null; payType: string; hourlyRate?: unknown; salaryRate?: unknown; vacationPercent?: unknown }) {
    if (!/^\d{9}$/.test(data.sin) || /^0+$/.test(data.sin)) throw new BadRequestException('A valid SIN is required');
    const sum = data.sin.split('').reduce((sum, char, index) => { const n = Number(char) * (index % 2 ? 2 : 1); return sum + (n > 9 ? n - 9 : n); }, 0);
    if (sum % 10) throw new BadRequestException('A valid SIN is required');
    if (data.terminationDate && data.terminationDate < data.hireDate) throw new BadRequestException('Termination date cannot precede hire date');
    if (data.payType === 'HOURLY' && !(Number(data.hourlyRate) > 0)) throw new BadRequestException('Hourly employees require a positive hourly rate');
    if (data.payType === 'SALARY' && !(Number(data.salaryRate) > 0)) throw new BadRequestException('Salaried employees require a positive annual salary');
    if (Number(data.vacationPercent ?? 4) > 100) throw new BadRequestException('Vacation percentage cannot exceed 100');
  }

  async create(organizationId: string, dto: CreateEmployeeDto) {
    await this.verifyCompanyAccess(organizationId, dto.companyId);

    this.validateEmployee({ ...dto, hireDate: parseDate(dto.hireDate, 'hire date') });
    const employeeNumber = dto.employeeNumber ?? await this.generateEmployeeNumber(dto.companyId);

    return this.prisma.employee.create({
      data: {
        employeeNumber,
        sin: dto.sin,
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email,
        province: dto.province,
        hireDate: new Date(dto.hireDate),
        payType: dto.payType,
        payFrequency: dto.payFrequency,
        salaryRate: dto.salaryRate,
        hourlyRate: dto.hourlyRate,
        commissionRate: dto.commissionRate,
        vacationPercent: dto.vacationPercent,
        td1Federal: dto.td1Federal,
        td1Provincial: dto.td1Provincial,
        company: { connect: { id: dto.companyId } },
      },
    });
  }

  async findAllByCompany(organizationId: string, companyId: string) {
    await this.verifyCompanyAccess(organizationId, companyId);
    return this.prisma.employee.findMany({ where: { companyId, isActive: true }, orderBy: { createdAt: 'desc' } });
  }

  async findAllByCompanyIncludingInactive(organizationId: string, companyId: string) {
    await this.verifyCompanyAccess(organizationId, companyId);
    return this.prisma.employee.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' } });
  }

  async findOne(organizationId: string, id: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException('Employee not found');
    await this.verifyCompanyAccess(organizationId, employee.companyId);
    return employee;
  }

  async update(organizationId: string, id: string, dto: UpdateEmployeeDto, userId?: string) {
    const employee = await this.findOne(organizationId, id);
    const data: Record<string, unknown> = {};
    if (dto.employeeNumber !== undefined) data.employeeNumber = dto.employeeNumber;
    if (dto.sin !== undefined) data.sin = dto.sin;
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.province !== undefined) data.province = dto.province;
    if (dto.hireDate !== undefined) data.hireDate = new Date(dto.hireDate);
    if (dto.terminationDate !== undefined) data.terminationDate = dto.terminationDate === null ? null : new Date(dto.terminationDate);
    if (dto.terminationReason !== undefined) data.terminationReason = dto.terminationReason;
    if (dto.payType !== undefined) data.payType = dto.payType;
    if (dto.payFrequency !== undefined) data.payFrequency = dto.payFrequency;
    if (dto.salaryRate !== undefined) data.salaryRate = dto.salaryRate;
    if (dto.hourlyRate !== undefined) data.hourlyRate = dto.hourlyRate;
    if (dto.commissionRate !== undefined) data.commissionRate = dto.commissionRate;
    if (dto.vacationPercent !== undefined) data.vacationPercent = dto.vacationPercent;
    if (dto.td1Federal !== undefined) data.td1Federal = dto.td1Federal;
    if (dto.td1Provincial !== undefined) data.td1Provincial = dto.td1Provincial;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    this.validateEmployee({ ...employee, ...data } as any);
    return this.prisma.$transaction(async tx => {
      const updated = await tx.employee.update({ where: { id: employee.id }, data: data as any });
      if (employee.userId && (dto.firstName !== undefined || dto.lastName !== undefined)) await tx.user.updateMany({ where: { id: employee.userId, organizationId, role: 'EMPLOYEE_SELF_SERVICE' }, data: { firstName: updated.firstName, lastName: updated.lastName } });
      if (updated.isActive !== employee.isActive) await tx.employeeStatusHistory.create({ data: { employeeId: employee.id, status: updated.isActive ? 'REACTIVATED' : 'DEACTIVATED', effectiveDate: updated.terminationDate || new Date(), reason: updated.terminationReason, changedById: userId } });
      return updated;
    });
  }

  async remove(organizationId: string, id: string) {
    const employee = await this.findOne(organizationId, id);
    return this.prisma.employee.update({ where: { id: employee.id }, data: { isActive: false, terminationDate: new Date() } });
  }
}