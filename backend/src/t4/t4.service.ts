import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';

@Injectable()
export class T4Service {
  constructor(private readonly prisma: PrismaService) {}

  async generateT4Slips(
    companyId: string,
    year: number,
    organizationId: string,
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company || company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    const employees = await this.prisma.employee.findMany({
      where: {
        companyId,
      },
    });

    const results = [];

    for (const employee of employees) {
      try {
        const slip = await this.generateT4SlipForEmployee(
          employee.id,
          year,
          organizationId,
        );
        results.push(slip);
      } catch (error) {
        if (error instanceof NotFoundException) {
          continue;
        }
        throw error;
      }
    }

    return results;
  }

  async generateT4SlipForEmployee(
    employeeId: string,
    year: number,
    organizationId: string,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: { company: true },
    });

    if (!employee || employee.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this employee');
    }

    const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
    const yearEndExclusive = new Date(`${year + 1}-01-01T00:00:00.000Z`);

    const payRunLines = await this.prisma.payRunLine.findMany({
      where: {
        employeeId,
        payRun: {
          status: {
            in: ['FINALIZED', 'PAID'],
          },
          payDate: {
            gte: yearStart,
            lt: yearEndExclusive,
          },
        },
      },
      include: {
        payRun: true,
      },
    });

    if (payRunLines.length === 0) {
      throw new NotFoundException(
        `No finalized or paid pay runs found for employee ${employeeId} in year ${year}`,
      );
    }

    let employmentIncome = 0;
    let cppContributions = 0;
    let cpp2Contributions = 0;
    let eiPremiums = 0;
    let incomeTaxDeducted = 0;
    let cppPensionableEarnings = 0;
    let cpp2PensionableEarnings = 0;
    let eiInsurableEarnings = 0;

    for (const line of payRunLines) {
      employmentIncome += Number(line.grossPay);
      cppContributions += Number(line.cppEmployee);
      cpp2Contributions += Number(line.cpp2Employee);
      eiPremiums += Number(line.eiEmployee);
      incomeTaxDeducted +=
        Number(line.federalTax) + Number(line.provincialTax);

      cppPensionableEarnings += Number(line.grossPay);
      cpp2PensionableEarnings += Number(line.grossPay);
      eiInsurableEarnings += Number(line.grossPay);
    }

    const existing = await this.prisma.t4Slip.findUnique({ where: { employeeId_year_companyId: { employeeId, year, companyId: employee.companyId } } });
    if (existing && ['FILED', 'AMENDED'].includes(existing.status)) throw new BadRequestException('Filed T4 slips require an amendment workflow');
    return this.prisma.t4Slip.upsert({
      where: {
        employeeId_year_companyId: {
          employeeId,
          year,
          companyId: employee.companyId,
        },
      },
      update: {
        employmentIncome,
        cppContributions,
        cpp2Contributions,
        eiPremiums,
        incomeTaxDeducted,
        cppPensionableEarnings,
        cpp2PensionableEarnings,
        eiInsurableEarnings,
        status: 'DRAFT',
      },
      create: {
        year,
        employeeId,
        companyId: employee.companyId,
        employmentIncome,
        cppContributions,
        cpp2Contributions,
        eiPremiums,
        incomeTaxDeducted,
        cppPensionableEarnings,
        cpp2PensionableEarnings,
        eiInsurableEarnings,
        status: 'DRAFT',
      },
    });
  }

  async getT4Slip(t4SlipId: string, organizationId: string) {
    const t4Slip = await this.prisma.t4Slip.findUnique({
      where: { id: t4SlipId },
      include: {
        employee: true,
        company: true,
      },
    });

    if (!t4Slip) {
      throw new NotFoundException('T4 slip not found');
    }

    if (t4Slip.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this T4 slip');
    }

    return t4Slip;
  }

  async getT4SlipsByCompany(
    companyId: string,
    year: number,
    organizationId: string,
  ) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company || company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    return this.prisma.t4Slip.findMany({
      where: {
        companyId,
        year,
      },
      include: {
        employee: true,
      },
      orderBy: {
        employee: {
          lastName: 'asc',
        },
      },
    });
  }

  generateCRAXml(t4Slip: any) {
    const escape = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const money = (value: unknown) => Number(value || 0).toFixed(2);

    return `<?xml version="1.0" encoding="UTF-8"?>
<T4Slip>
  <EmployeeSIN>${escape(t4Slip.employee.sin)}</EmployeeSIN>
  <EmployeeName>${escape(t4Slip.employee.firstName)} ${escape(t4Slip.employee.lastName)}</EmployeeName>
  <EmploymentIncome>${money(t4Slip.employmentIncome)}</EmploymentIncome>
  <CPPContributions>${money(t4Slip.cppContributions)}</CPPContributions>
  <CPP2Contributions>${money(t4Slip.cpp2Contributions)}</CPP2Contributions>
  <EIPremiums>${money(t4Slip.eiPremiums)}</EIPremiums>
  <IncomeTaxDeducted>${money(t4Slip.incomeTaxDeducted)}</IncomeTaxDeducted>
  <CPPPensionableEarnings>${money(t4Slip.cppPensionableEarnings)}</CPPPensionableEarnings>
  <CPP2PensionableEarnings>${money(t4Slip.cpp2PensionableEarnings)}</CPP2PensionableEarnings>
  <EIInsurableEarnings>${money(t4Slip.eiInsurableEarnings)}</EIInsurableEarnings>
  <TaxationYear>${escape(t4Slip.year)}</TaxationYear>
  <EmployerCRAAccount>${escape(t4Slip.company.craPayrollAccount)}</EmployerCRAAccount>
</T4Slip>`;
  }
}
