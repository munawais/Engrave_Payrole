import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

const prisma = new PrismaClient();

@Injectable()
export class EmployeeService {
  private async verifyCompanyAccess(organizationId: string, companyId: string) {
    const company = await prisma.company.findUnique({ where: { id: companyId } });

    if (!company) {
      throw new NotFoundException('Company not found');
    }
    if (company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    return company;
  }

  async create(organizationId: string, dto: CreateEmployeeDto) {
    await this.verifyCompanyAccess(organizationId, dto.companyId);

    return prisma.employee.create({
      data: {
        ...dto,
        hireDate: new Date(dto.hireDate),
      },
    });
  }

  async findAllByCompany(organizationId: string, companyId: string) {
    await this.verifyCompanyAccess(organizationId, companyId);

    return prisma.employee.findMany({
      where: { companyId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(organizationId: string, id: string) {
    const employee = await prisma.employee.findUnique({ where: { id } });

    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    await this.verifyCompanyAccess(organizationId, employee.companyId);

    return employee;
  }

  async update(organizationId: string, id: string, dto: UpdateEmployeeDto) {
    const employee = await this.findOne(organizationId, id);

    const data: any = { ...dto };
    if (dto.hireDate) data.hireDate = new Date(dto.hireDate);
    if (dto.terminationDate) data.terminationDate = new Date(dto.terminationDate);

    return prisma.employee.update({
      where: { id: employee.id },
      data,
    });
  }

  async remove(organizationId: string, id: string) {
    const employee = await this.findOne(organizationId, id);

    return prisma.employee.update({
      where: { id: employee.id },
      data: { isActive: false },
    });
  }
}