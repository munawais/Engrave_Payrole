import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class ROEService {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  /**
   * Create a new ROE for an employee
   */
  async createROE(
    employeeId: string,
    reasonForLeaving: string,
    interruptionDate: string,
    organizationId: string,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: { company: true },
    });

    if (!employee || employee.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this employee');
    }

    // Generate unique reference number
    const referenceNumber = `ROE-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Calculate insurable earnings and hours (52 weeks before interruption date)
    const interruptionDateObj = new Date(interruptionDate);
    const fiftyTwoWeeksAgo = new Date(interruptionDateObj);
    fiftyTwoWeeksAgo.setDate(fiftyTwoWeeksAgo.getDate() - 364);

    const payRunLines = await this.prisma.payRunLine.findMany({
      where: {
        employeeId,
        payRun: {
          payPeriodStart: {
            gte: fiftyTwoWeeksAgo,
          },
          payPeriodEnd: {
            lte: interruptionDateObj,
          },
        },
      },
      include: {
        payRun: true,
      },
      orderBy: {
        payRun: {
          payPeriodStart: 'asc',
        },
      },
    });

    let insurableEarnings = 0;
    let insurableHours = 0;
    const payPeriods = [];

    for (const line of payRunLines) {
      insurableEarnings += Number(line.grossPay);
      insurableHours += Number(line.regularHours) + Number(line.overtimeHours);

      payPeriods.push({
        startDate: line.payRun.payPeriodStart,
        endDate: line.payRun.payPeriodEnd,
        insurableHours: Number(line.regularHours) + Number(line.overtimeHours),
        insurableEarnings: Number(line.grossPay),
      });
    }

    // Get first and last pay period dates
    const firstPayPeriod = payRunLines[0]?.payRun;
    const lastPayPeriod = payRunLines[payRunLines.length - 1]?.payRun;

    const roe = await this.prisma.rOE.create({
      data: {
        referenceNumber,
        employeeId,
        companyId: employee.companyId,
        issueDate: new Date(),
        reasonForLeaving: reasonForLeaving as any,
        interruptionDate: interruptionDateObj,
        insurableEarnings,
        insurableHours,
        payPeriods: payPeriods as any,
        firstPayPeriodStart: firstPayPeriod?.payPeriodStart,
        firstPayPeriodEnd: firstPayPeriod?.payPeriodEnd,
        lastPayPeriodStart: lastPayPeriod?.payPeriodStart,
        lastPayPeriodEnd: lastPayPeriod?.payPeriodEnd,
        status: 'DRAFT',
      },
      include: {
        employee: true,
        company: true,
      },
    });

    return roe;
  }

  /**
   * Get ROE by ID
   */
  async getROE(roeId: string, organizationId: string) {
    const roe = await this.prisma.rOE.findUnique({
      where: { id: roeId },
      include: {
        employee: true,
        company: true,
      },
    });

    if (!roe) {
      throw new NotFoundException('ROE not found');
    }

    if (roe.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this ROE');
    }

    return roe;
  }

  /**
   * Get all ROEs for a company
   */
  async getROEsByCompany(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company || company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    return this.prisma.rOE.findMany({
      where: {
        companyId,
      },
      include: {
        employee: true,
      },
      orderBy: {
        issueDate: 'desc',
      },
    });
  }

  /**
   * Generate Service Canada XML for ROE
   */
  generateServiceCanadaXml(roe: any) {
    // Simplified version - Service Canada has specific XML schema (ROE Web)
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ROE>
  <ReferenceNumber>${roe.referenceNumber}</ReferenceNumber>
  <EmployeeSIN>${roe.employee.sin}</EmployeeSIN>
  <EmployeeName>${roe.employee.firstName} ${roe.employee.lastName}</EmployeeName>
  <ReasonForLeaving>${roe.reasonForLeaving}</ReasonForLeaving>
  <InterruptionDate>${roe.interruptionDate.toISOString()}</InterruptionDate>
  <InsurableEarnings>${roe.insurableEarnings.toFixed(2)}</InsurableEarnings>
  <InsurableHours>${roe.insurableHours.toFixed(2)}</InsurableHours>
  <VacationPay>${roe.vacationPay.toFixed(2)}</VacationPay>
  <EmployerCRAAccount>${roe.company.craPayrollAccount}</EmployerCRAAccount>
  <IssueDate>${roe.issueDate.toISOString()}</IssueDate>
</ROE>`;

    return xml;
  }
}