import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class T4Service {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  /**
   * Generate T4 slips for all employees in a company for a given year
   */
  async generateT4Slips(companyId: string, year: number, organizationId: string) {
    // Verify company access
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company || company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    // Get all active employees for this company
    const employees = await this.prisma.employee.findMany({
      where: {
        companyId,
        isActive: true,
      },
    });

    const t4Slips = [];

    for (const employee of employees) {
      const t4Slip = await this.generateT4SlipForEmployee(employee.id, year, organizationId);
      t4Slips.push(t4Slip);
    }

    return t4Slips;
  }

  /**
   * Generate T4 slip for a specific employee
   */
  async generateT4SlipForEmployee(employeeId: string, year: number, organizationId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: { company: true },
    });

    if (!employee || employee.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this employee');
    }

    // Get all pay runs for this employee in the given year
    const payRunLines = await this.prisma.payRunLine.findMany({
      where: {
        employeeId,
        payRun: {
          payPeriodStart: {
            gte: new Date(`${year}-01-01`),
          },
          payPeriodEnd: {
            lte: new Date(`${year}-12-31`),
          },
        },
      },
      include: {
        payRun: true,
      },
    });

    if (payRunLines.length === 0) {
      throw new NotFoundException(`No pay runs found for employee ${employeeId} in year ${year}`);
    }

    // Accumulate T4 boxes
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
      incomeTaxDeducted += Number(line.federalTax) + Number(line.provincialTax);
      cppPensionableEarnings += Number(line.grossPay); // Most employment income is CPP pensionable
      cpp2PensionableEarnings += Number(line.grossPay);
      eiInsurableEarnings += Number(line.grossPay); // Most employment income is EI insurable
    }

    // Create or update T4 slip
    const t4Slip = await this.prisma.t4Slip.upsert({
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

    return t4Slip;
  }

  /**
   * Get T4 slip by ID
   */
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

  /**
   * Get all T4 slips for a company and year
   */
  async getT4SlipsByCompany(companyId: string, year: number, organizationId: string) {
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

  /**
   * Generate CRA-compatible XML for a T4 slip
   */
  generateCRAXml(t4Slip: any) {
    // This is a simplified version - CRA has specific XML schema requirements
    // You'll need to implement the full CRA Internet File Transmission (IFT) format
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<T4Slip>
  <EmployeeSIN>${t4Slip.employee.sin}</EmployeeSIN>
  <EmployeeName>${t4Slip.employee.firstName} ${t4Slip.employee.lastName}</EmployeeName>
  <EmploymentIncome>${t4Slip.employmentIncome.toFixed(2)}</EmploymentIncome>
  <CPPContributions>${t4Slip.cppContributions.toFixed(2)}</CPPContributions>
  <CPP2Contributions>${t4Slip.cpp2Contributions.toFixed(2)}</CPP2Contributions>
  <EIPremiums>${t4Slip.eiPremiums.toFixed(2)}</EIPremiums>
  <IncomeTaxDeducted>${t4Slip.incomeTaxDeducted.toFixed(2)}</IncomeTaxDeducted>
  <CPPPensionableEarnings>${t4Slip.cppPensionableEarnings.toFixed(2)}</CPPPensionableEarnings>
  <CPP2PensionableEarnings>${t4Slip.cpp2PensionableEarnings.toFixed(2)}</CPP2PensionableEarnings>
  <EIInsurableEarnings>${t4Slip.eiInsurableEarnings.toFixed(2)}</EIInsurableEarnings>
  <TaxationYear>${t4Slip.year}</TaxationYear>
  <EmployerCRAAccount>${t4Slip.company.craPayrollAccount}</EmployerCRAAccount>
</T4Slip>`;

    return xml;
  }
}