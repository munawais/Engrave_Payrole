import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/company.dto';

type RemittanceFrequency = 'MONTHLY' | 'QUARTERLY';
const membershipSelect = { companyId: true, role: true, isOwner: true, canManageRoles: true, canViewPayslips: true } as const;

@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, dto: CreateCompanyDto, userId: string) {
    const company = await this.prisma.company.create({
      data: { ...dto, organizationId, memberships: { create: { userId, role: 'OWNER', isOwner: true, canManageRoles: true, isActive: true } } },
    });
    return { ...company, membership: { role: 'OWNER', isOwner: true, canManageRoles: true, canViewPayslips: true } };
  }

  async findAll(organizationId: string, userId: string) {
    const memberships = await this.prisma.companyMembership.findMany({
      where: {
        userId,
        isActive: true,
      },
      select: membershipSelect,
    });

    const companyIds = memberships.map((membership) => membership.companyId);

    if (companyIds.length === 0) {
      return [];
    }

    const companies = await this.prisma.company.findMany({
      where: {
        id: { in: companyIds },
        organizationId,
        isActive: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return companies.map(company => ({ ...company, membership: memberships.find(member => member.companyId === company.id) }));
  }

  async findOne(organizationId: string, id: string, userId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id },
    });

    if (!company) {
      throw new NotFoundException('Company not found');
    }

    if (company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    const membership = await this.prisma.companyMembership.findFirst({
      where: {
        userId,
        companyId: id,
        isActive: true,
      },
      select: membershipSelect,
    });

    if (!membership) {
      throw new ForbiddenException('You do not have access to this company');
    }

    return { ...company, membership };
  }

  async update(organizationId: string, id: string, dto: UpdateCompanyDto, userId: string) {
    await this.findOne(organizationId, id, userId);

    return this.prisma.company.update({
      where: { id },
      data: dto,
    });
  }

  async updateRemittanceFrequency(
    organizationId: string,
    id: string,
    remittanceFrequency: RemittanceFrequency,
    userId: string,
  ) {
    const allowedFrequencies: RemittanceFrequency[] = [
            'MONTHLY',
      'QUARTERLY',
    ];

    if (!allowedFrequencies.includes(remittanceFrequency)) {
      throw new BadRequestException(
        'Remittance frequency must be MONTHLY or QUARTERLY.',
      );
    }

    await this.findOne(organizationId, id, userId);

    return this.prisma.company.update({
      where: { id },
      data: {
        remittanceFrequency,
      },
    });
  }

  async remove(organizationId: string, id: string, userId: string) {
    await this.findOne(organizationId, id, userId);

    return this.prisma.company.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
