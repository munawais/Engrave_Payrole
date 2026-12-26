import { parseDate } from '../date';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';

type RemittanceTotals = {
  totalEmployeeCpp: number;
  totalEmployeeCpp2: number;
  totalEmployeeEi: number;
  totalFederalTax: number;
  totalProvincialTax: number;
  totalEmployerCpp: number;
  totalEmployerCpp2: number;
  totalEmployerEi: number;
  totalSourceDeductions: number;
  totalEmployerContributions: number;
  totalRemittance: number;
};

@Injectable()
export class RemittanceService {
  constructor(private readonly prisma: PrismaService) {}

  private parseDate(value: string, label: string): Date {
    return parseDate(value, label);
  }

  private async assertCompanyAccess(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });

    if (!company || company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company.');
    }

    return company;
  }

  private zeroTotals(): RemittanceTotals {
    return {
      totalEmployeeCpp: 0,
      totalEmployeeCpp2: 0,
      totalEmployeeEi: 0,
      totalFederalTax: 0,
      totalProvincialTax: 0,
      totalEmployerCpp: 0,
      totalEmployerCpp2: 0,
      totalEmployerEi: 0,
      totalSourceDeductions: 0,
      totalEmployerContributions: 0,
      totalRemittance: 0,
    };
  }

  private calculateTotals(lines: any[]): RemittanceTotals {
    const totals = this.zeroTotals();

    for (const line of lines) {
      totals.totalEmployeeCpp += Number(line.cppEmployee || 0);
      totals.totalEmployeeCpp2 += Number(line.cpp2Employee || 0);
      totals.totalEmployeeEi += Number(line.eiEmployee || 0);
      totals.totalFederalTax += Number(line.federalTax || 0);
      totals.totalProvincialTax += Number(line.provincialTax || 0);
      totals.totalEmployerCpp += Number(line.cppEmployer || 0);
      totals.totalEmployerCpp2 += Number(line.cpp2Employer || 0);
      totals.totalEmployerEi += Number(line.eiEmployer || 0);
    }

    totals.totalSourceDeductions =
      totals.totalEmployeeCpp +
      totals.totalEmployeeCpp2 +
      totals.totalEmployeeEi +
      totals.totalFederalTax +
      totals.totalProvincialTax;

    totals.totalEmployerContributions =
      totals.totalEmployerCpp +
      totals.totalEmployerCpp2 +
      totals.totalEmployerEi;

    totals.totalRemittance =
      totals.totalSourceDeductions + totals.totalEmployerContributions;

    for (const key of Object.keys(totals) as Array<keyof RemittanceTotals>) {
      totals[key] = Number(totals[key].toFixed(2));
    }

    return totals;
  }

  private async eligibleLines(companyId: string, periodStart: Date, periodEnd: Date) {
    const endExclusive = new Date(periodEnd);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);

    return this.prisma.payRunLine.findMany({
      where: {
        payRun: {
          companyId,
          status: { in: ['FINALIZED', 'PAID'] },
          payDate: { gte: periodStart, lt: endExclusive },
        },
        remittanceLines: { none: {} },
      },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
        payRun: {
          select: {
            id: true,
            name: true,
            payDate: true,
            payPeriodStart: true,
            payPeriodEnd: true,
            status: true,
          },
        },
      },
      orderBy: [
        { payRun: { payDate: 'asc' } },
        { employee: { lastName: 'asc' } },
      ],
    });
  }

  async preview(companyId: string, periodStartValue: string, periodEndValue: string, organizationId: string) {
    await this.assertCompanyAccess(companyId, organizationId);

    const periodStart = this.parseDate(periodStartValue, 'period start date');
    const periodEnd = this.parseDate(periodEndValue, 'period end date');

    if (periodStart > periodEnd) {
      throw new BadRequestException('The remittance period start date must be on or before the end date.');
    }

    const lines = await this.eligibleLines(companyId, periodStart, periodEnd);
    const totals = this.calculateTotals(lines);

    return {
      companyId,
      periodStart: periodStartValue,
      periodEnd: periodEndValue,
      eligibleLineCount: lines.length,
      totals,
      lines: lines.map((line) => ({
        id: line.id,
        payRunId: line.payRunId,
        payRunName: line.payRun.name,
        payDate: line.payRun.payDate,
        payPeriodStart: line.payRun.payPeriodStart,
        payPeriodEnd: line.payRun.payPeriodEnd,
        payRunStatus: line.payRun.status,
        employee: line.employee,
        grossPay: Number(line.grossPay),
        cppEmployee: Number(line.cppEmployee),
        cpp2Employee: Number(line.cpp2Employee),
        eiEmployee: Number(line.eiEmployee),
        federalTax: Number(line.federalTax),
        provincialTax: Number(line.provincialTax),
        cppEmployer: Number(line.cppEmployer),
        cpp2Employer: Number(line.cpp2Employer),
        eiEmployer: Number(line.eiEmployer),
      })),
    };
  }

  async create(companyId: string, periodStartValue: string, periodEndValue: string, organizationId: string) {
    const existing = await this.prisma.remittance.findFirst({
      where: {
        companyId,
        periodStart: this.parseDate(periodStartValue, 'period start date'),
        periodEnd: this.parseDate(periodEndValue, 'period end date'),
        status: 'DRAFT',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing) return this.findOne(existing.id, organizationId);

    const preview = await this.preview(companyId, periodStartValue, periodEndValue, organizationId);

    if (!preview.eligibleLineCount) {
      throw new BadRequestException('No unremitted finalized or paid payroll lines were found for this period.');
    }


    return this.prisma.remittance.create({
      data: {
        companyId,
        periodStart: this.parseDate(periodStartValue, 'period start date'),
        periodEnd: this.parseDate(periodEndValue, 'period end date'),
        ...preview.totals,
        status: 'DRAFT',
        lines: {
          create: preview.lines.map((line) => ({
            payRunLineId: line.id,
            payRunId: line.payRunId,
            payDate: line.payDate,
            grossPay: line.grossPay,
            cppEmployee: line.cppEmployee,
            cpp2Employee: line.cpp2Employee,
            eiEmployee: line.eiEmployee,
            federalTax: line.federalTax,
            provincialTax: line.provincialTax,
            cppEmployer: line.cppEmployer,
            cpp2Employer: line.cpp2Employer,
            eiEmployer: line.eiEmployer,
          })),
        },
      },
      include: { company: true, lines: true },
    });
  }

  async findByCompany(companyId: string, organizationId: string) {
    await this.assertCompanyAccess(companyId, organizationId);
    return this.prisma.remittance.findMany({
      where: { companyId },
      include: { lines: true },
      orderBy: { periodEnd: 'desc' },
    });
  }

  async findOne(id: string, organizationId: string) {
    const remittance = await this.prisma.remittance.findUnique({
      where: { id },
      include: { company: true, lines: true },
    });

    if (!remittance) throw new NotFoundException('Remittance not found.');
    if (remittance.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this remittance.');
    }

    return remittance;
  }

  async markPaid(
    id: string,
    body: { paymentDate?: string; paymentMethod?: string; paymentReference?: string },
    userId: string,
    organizationId: string,
  ) {
    if (process.env.NODE_ENV === 'production' && process.env.PAYROLL_COMPLIANCE_VERIFIED !== 'true') throw new BadRequestException('Live remittance payment recording requires verified payroll calculations');
    const remittance = await this.findOne(id, organizationId);

    if (remittance.status !== 'DRAFT') {
      throw new BadRequestException('Only a draft remittance can be marked as paid.');
    }

    const paymentDate = body.paymentDate
      ? this.parseDate(body.paymentDate, 'payment date')
      : new Date();
    const paymentMethod = String(body.paymentMethod || '').trim().toUpperCase();
    if (process.env.NODE_ENV === 'production' && paymentMethod === 'TEST') throw new BadRequestException('Choose a real payment method');

    if (!paymentMethod) throw new BadRequestException('A payment method is required.');

    return this.prisma.remittance.update({
      where: { id, status: 'DRAFT' },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        paidBy: userId,
        paymentDate,
        paymentMethod,
        paymentReference: body.paymentReference ? String(body.paymentReference).trim() : null,
      },
      include: { company: true, lines: true },
    });
  }
}
