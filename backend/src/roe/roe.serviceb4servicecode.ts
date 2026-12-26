import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class ROEService {
  private readonly prisma = new PrismaClient();

  async createROE(employeeId: string, reasonForLeaving: string, interruptionDate: string, organizationId: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId }, include: { company: true } });
    if (!employee || employee.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this employee');

    const interruptionDateObj = new Date(interruptionDate);
    if (Number.isNaN(interruptionDateObj.getTime())) throw new Error('Invalid interruption date');

    const startDate = new Date(interruptionDateObj);
    startDate.setDate(startDate.getDate() - 364);
    const payRunLines = await this.prisma.payRunLine.findMany({ where: { employeeId, payRun: { payPeriodStart: { gte: startDate }, payPeriodEnd: { lte: interruptionDateObj } } }, include: { payRun: true }, orderBy: { payRun: { payPeriodStart: 'asc' } } });
    const insurableEarnings = payRunLines.reduce((total, line) => total + Number(line.grossPay), 0);
    const insurableHours = payRunLines.reduce((total, line) => total + Number(line.regularHours) + Number(line.overtimeHours), 0);
    const payPeriods = payRunLines.map((line) => ({ startDate: line.payRun.payPeriodStart, endDate: line.payRun.payPeriodEnd, insurableHours: Number(line.regularHours) + Number(line.overtimeHours), insurableEarnings: Number(line.grossPay) }));
    const first = payRunLines[0]?.payRun;
    const last = payRunLines[payRunLines.length - 1]?.payRun;

    return this.prisma.rOE.create({ data: { referenceNumber: `ROE-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`, employeeId, companyId: employee.companyId, issueDate: new Date(), reasonForLeaving: reasonForLeaving as any, interruptionDate: interruptionDateObj, insurableEarnings, insurableHours, payPeriods, firstPayPeriodStart: first?.payPeriodStart, firstPayPeriodEnd: first?.payPeriodEnd, lastPayPeriodStart: last?.payPeriodStart, lastPayPeriodEnd: last?.payPeriodEnd, status: 'DRAFT' }, include: { employee: true, company: true } });
  }

  async getROE(roeId: string, organizationId: string) {
    const roe = await this.prisma.rOE.findUnique({ where: { id: roeId }, include: { employee: true, company: true } });
    if (!roe) throw new NotFoundException('ROE not found');
    if (roe.company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this ROE');
    return roe;
  }

  async getROEsByCompany(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company || company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this company');
    return this.prisma.rOE.findMany({ where: { companyId }, include: { employee: true }, orderBy: { issueDate: 'desc' } });
  }

  generateServiceCanadaXml(roe: any) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<ROE>\n  <ReferenceNumber>${roe.referenceNumber}</ReferenceNumber>\n  <SIN>${roe.employee.sin}</SIN>\n  <EmployeeName>${roe.employee.firstName} ${roe.employee.lastName}</EmployeeName>\n  <ReasonForLeaving>${roe.reasonForLeaving}</ReasonForLeaving>\n  <InterruptionDate>${roe.interruptionDate.toISOString()}</InterruptionDate>\n  <InsurableEarnings>${Number(roe.insurableEarnings).toFixed(2)}</InsurableEarnings>\n  <InsurableHours>${Number(roe.insurableHours).toFixed(2)}</InsurableHours>\n  <VacationPay>${Number(roe.vacationPay || 0).toFixed(2)}</VacationPay>\n  <PayrollAccount>${roe.company.craPayrollAccount || ''}</PayrollAccount>\n  <IssueDate>${roe.issueDate.toISOString()}</IssueDate>\n</ROE>`;
  }
}
