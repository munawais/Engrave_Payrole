import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import { SaveCompanyPayPeriodDto } from "./company-pay-period.dto";

@Injectable()
export class CompanyPayPeriodService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccess(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company) throw new NotFoundException("Company not found");
    if (company.organizationId !== organizationId) {
      throw new ForbiddenException("You do not have access to this company");
    }
  }

  async getActive(companyId: string, organizationId: string) {
    await this.assertAccess(companyId, organizationId);

    return this.prisma.companyPayPeriod.findFirst({
      where: { companyId, isActive: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  async save(dto: SaveCompanyPayPeriodDto, organizationId: string) {
    await this.assertAccess(dto.companyId, organizationId);

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    const payDate = new Date(dto.payDate);

    if (startDate > endDate) {
      throw new BadRequestException("Period start must be before period end");
    }

    if (payDate < endDate) {
      throw new BadRequestException("Pay date must be on or after the period end");
    }

    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Company" WHERE id = ${dto.companyId} FOR UPDATE`;
      await tx.companyPayPeriod.updateMany({ where: { companyId: dto.companyId, isActive: true }, data: { isActive: false } });
      return tx.companyPayPeriod.create({ data: { companyId: dto.companyId, startDate, endDate, payDate, frequency: dto.frequency, isActive: true } });
    });
  }
}