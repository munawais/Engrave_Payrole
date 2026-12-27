import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PayRun } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { PayrollCalculationService, PayrollCalculationRules } from './payroll-calculation.service';
import { CreatePayRunDto } from './dto/create-payrun.dto';
import { PayrollRulesService } from '../payroll-rules/payroll-rules.service';
import { PaymentDto } from '../payment.dto';
import { parseDate } from '../date';
import { payslipSnapshot } from '../pay-stub/payslip-snapshot';
import { samplePayrollVisible } from '../sample-payroll';

const include = { company: true, lines: { include: { employee: true, ruleSet: true } } } as const;

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService, private readonly calculationService: PayrollCalculationService, private readonly payrollRulesService: PayrollRulesService) {}

  private rulesConfig(rules: any): PayrollCalculationRules {
    const numericKeys = ['cppExemption', 'cppRate', 'cppMaximumPensionable', 'cppMaximumEmployee', 'cpp2Rate', 'cpp2MaximumPensionable', 'cpp2MaximumEmployee', 'eiRate', 'eiMaximumEmployee', 'federalBasicAmount', 'provincialBasicAmount'];
    return { ...Object.fromEntries(numericKeys.map(key => [key, Number(rules[key])])), federalTaxBrackets: rules.federalTaxBrackets, provincialTaxBrackets: rules.provincialTaxBrackets } as PayrollCalculationRules;
  }

  private async assertCompanyAccess(companyId: string, organizationId: string, db: Prisma.TransactionClient = this.prisma) {
    const company = await db.company.findUnique({ where: { id: companyId } });
    if (!company?.isActive || company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this company');
  }

  private async hours(db: Prisma.TransactionClient, employee: { id: string; hireDate: Date; terminationDate: Date | null }, start: Date, end: Date) {
    const total = await db.payPeriodHours.findUnique({ where: { employeeId_payPeriodStart_payPeriodEnd: { employeeId: employee.id, payPeriodStart: start, payPeriodEnd: end } } });
    if (total) return { regularHours: Number(total.regularHours), overtimeHours: Number(total.overtimeHours) };
    const endExclusive = new Date(Math.min(end.getTime(), employee.terminationDate?.getTime() ?? Infinity) + 86400000);
    const entries = await db.timeEntry.findMany({ where: { employeeId: employee.id, workDate: { gte: employee.hireDate > start ? employee.hireDate : start, lt: endExclusive }, status: 'APPROVED' } });
    return entries.reduce((sum, e) => ({ regularHours: sum.regularHours + Number(e.regularHours), overtimeHours: sum.overtimeHours + Number(e.overtimeHours) }), { regularHours: 0, overtimeHours: 0 });
  }

  private async calculateLines(db: Prisma.TransactionClient, run: PayRun, employeeIds: string[]) {
    const totals = { totalGross: new Prisma.Decimal(0), totalDeductions: new Prisma.Decimal(0), totalNet: new Prisma.Decimal(0), totalEmployerContributions: new Prisma.Decimal(0) };
    for (const employeeId of employeeIds) {
      const employee = await db.employee.findUnique({ where: { id: employeeId } });
      if (!employee || employee.companyId !== run.companyId) throw new BadRequestException('Employee does not belong to this company');
      if (employee.hireDate > run.payPeriodEnd || employee.terminationDate && employee.terminationDate < run.payPeriodStart || !employee.isActive && !employee.terminationDate) throw new BadRequestException('Employee is not eligible for this pay period');
      if (employee.payFrequency !== run.frequency) throw new BadRequestException('Employee and pay-run frequencies must match');
      if (employee.payType === 'SALARY' && (employee.hireDate > run.payPeriodStart || employee.terminationDate && employee.terminationDate < run.payPeriodEnd)) throw new BadRequestException('Partial-period salary requires a reviewed proration before payroll can be processed');
      const rules = await this.payrollRulesService.getRulesForProvince(employee.province, run.payDate, db);
      const hours = await this.hours(db, employee, run.payPeriodStart, run.payPeriodEnd);
      const yearStart = new Date(Date.UTC(run.payDate.getUTCFullYear(), 0, 1));
      const yearEnd = new Date(Date.UTC(run.payDate.getUTCFullYear() + 1, 0, 1));
      const previous = await db.payRunLine.aggregate({
        where: { employeeId, payRunId: { not: run.id }, payRun: { status: { in: ['FINALIZED', 'PAID'] }, payDate: { gte: yearStart, lt: yearEnd } } },
        _sum: { grossPay: true, cppEmployee: true, cpp2Employee: true, eiEmployee: true },
      });
      const result = this.calculationService.calculate([{ employee, ...hours, ytd: { gross: Number(previous._sum.grossPay ?? 0), cpp: Number(previous._sum.cppEmployee ?? 0), cpp2: Number(previous._sum.cpp2Employee ?? 0), ei: Number(previous._sum.eiEmployee ?? 0) } }], run.frequency, this.rulesConfig(rules))[0];
      const line = await db.payRunLine.findFirst({ where: { payRunId: run.id, employeeId } });
      const data = { ruleSetId: rules.id, ...hours, ...result };
      if (line) await db.payRunLine.update({ where: { id: line.id }, data });
      else await db.payRunLine.create({ data: { payRunId: run.id, ...data } });
      totals.totalGross = totals.totalGross.add(result.grossPay);
      totals.totalDeductions = totals.totalDeductions.add(result.totalDeductions);
      totals.totalNet = totals.totalNet.add(result.netPay);
      totals.totalEmployerContributions = totals.totalEmployerContributions.add(result.totalEmployerContributions);
    }
    return totals;
  }

  async create(dto: CreatePayRunDto, userId: string, organizationId: string) {
    const start = parseDate(dto.payPeriodStart, 'period start');
    const end = parseDate(dto.payPeriodEnd, 'period end');
    const payDate = parseDate(dto.payDate, 'pay date');
    if (start > end || payDate < end) throw new BadRequestException('Pay dates must be in order');
    if (dto.employeeIds && !dto.employeeIds.length) throw new BadRequestException('Select at least one employee');
    return this.prisma.$transaction(async db => {
      await this.assertCompanyAccess(dto.companyId, organizationId, db);
      const employees = await db.employee.findMany({ where: { companyId: dto.companyId, hireDate: { lte: end }, OR: [{ isActive: true, terminationDate: null }, { terminationDate: { gte: start } }], ...(dto.employeeIds ? { id: { in: [...new Set(dto.employeeIds)] } } : {}) } });
      if (!employees.length || dto.employeeIds && employees.length !== new Set(dto.employeeIds).size) throw new BadRequestException('Select eligible employees belonging to this company');
      const duplicate = await db.payRunLine.findFirst({ where: { employeeId: { in: employees.map(e => e.id) }, payRun: { companyId: dto.companyId, status: { not: 'SAMPLE' }, payPeriodStart: { lte: end }, payPeriodEnd: { gte: start } } } });
      if (duplicate) throw new BadRequestException('An employee already has payroll for an overlapping period');
      const run = await db.payRun.create({ data: { companyId: dto.companyId, name: dto.name, payPeriodStart: start, payPeriodEnd: end, payDate, frequency: dto.frequency, createdBy: userId, status: 'DRAFT' } });
      const totals = await this.calculateLines(db, run, employees.map(e => e.id));
      return db.payRun.update({ where: { id: run.id }, data: totals, include });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
  }

  private async lockedRun(db: Prisma.TransactionClient, id: string, organizationId: string) {
    await db.$queryRaw`SELECT id FROM "PayRun" WHERE id = ${id} FOR UPDATE`;
    const run = await db.payRun.findUnique({ where: { id }, include });
    if (!run) throw new NotFoundException('Pay run not found');
    await this.assertCompanyAccess(run.companyId, organizationId, db);
    if (run.status === 'SAMPLE') throw new BadRequestException('Sample payslips cannot be processed as payroll');
    return run;
  }

  async calculate(id: string, organizationId: string) {
    return this.prisma.$transaction(async db => {
      const run = await this.lockedRun(db, id, organizationId);
      if (!['DRAFT', 'CALCULATED'].includes(run.status)) throw new BadRequestException('Finalized or paid payroll cannot be recalculated');
      if (!run.lines.length) throw new BadRequestException('Pay run contains no employees');
      const totals = await this.calculateLines(db, run, run.lines.map(l => l.employeeId));
      return db.payRun.update({ where: { id }, data: { ...totals, status: 'CALCULATED' }, include });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
  }

  async finalize(id: string, userId: string, organizationId: string) {
    // The legacy engine lacks jurisdiction-specific deductions and verified filing schemas.
    if (process.env.NODE_ENV === 'production' && process.env.PAYROLL_COMPLIANCE_VERIFIED !== 'true') throw new BadRequestException('Live payroll is disabled until payroll calculations have been independently verified');
    return this.prisma.$transaction(async db => {
      const run = await this.lockedRun(db, id, organizationId);
      if (run.status !== 'CALCULATED' || !run.lines.length) throw new BadRequestException('Only a calculated, non-empty pay run can be finalized');
      // Serializing finalization per company prevents two runs from consuming the same annual cap.
      await db.$queryRaw`SELECT id FROM "Company" WHERE id = ${run.companyId} FOR UPDATE`;
      const totals = await this.calculateLines(db, run, run.lines.map(l => l.employeeId));
      if (!totals.totalGross.equals(run.totalGross) || !totals.totalDeductions.equals(run.totalDeductions) || !totals.totalNet.equals(run.totalNet)) throw new BadRequestException('Payroll inputs changed. Recalculate and review before finalizing');
      for (const line of run.lines) {
        await db.payRunLine.update({ where: { id: line.id }, data: { payslipSnapshot: payslipSnapshot(run.company, line.employee) } });
      }
      return db.payRun.update({ where: { id }, data: { status: 'FINALIZED', finalizedAt: new Date(), finalizedBy: userId }, include });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
  }

  async markPaid(id: string, body: PaymentDto, userId: string, organizationId: string) {
    if (process.env.NODE_ENV === 'production' && process.env.PAYROLL_COMPLIANCE_VERIFIED !== 'true') throw new BadRequestException('Live payroll is disabled until payroll calculations have been independently verified');
    if (body.paymentMethod === 'TEST' && process.env.NODE_ENV === 'production') throw new BadRequestException('Choose a real payment method');
    return this.prisma.$transaction(async db => {
      const run = await this.lockedRun(db, id, organizationId);
      if (run.status !== 'FINALIZED') throw new BadRequestException('Only finalized payroll can be marked paid');
      const paymentDate = body.paymentDate ? parseDate(body.paymentDate, 'payment date') : new Date();
      return db.payRun.update({ where: { id }, data: { status: 'PAID', paidAt: new Date(), paidBy: userId, paymentDate, paymentMethod: body.paymentMethod, paymentReference: body.paymentReference?.trim() || null }, include });
    });
  }

  async findAll(organizationId: string, companyId: string, includeSamples = false) {
    await this.assertCompanyAccess(companyId, organizationId);
    const showSamples = includeSamples && samplePayrollVisible(organizationId);
    const runs = await this.prisma.payRun.findMany({ where: { companyId, ...(showSamples ? {} : { status: { not: 'SAMPLE' as const } }) }, include, orderBy: { payDate: 'desc' } });
    return runs.map(run => ({ ...run, employeeCount: run.lines.length, totalRegularHours: run.lines.reduce((n,l) => n + Number(l.regularHours), 0), totalOvertimeHours: run.lines.reduce((n,l) => n + Number(l.overtimeHours), 0), totalHours: run.lines.reduce((n,l) => n + Number(l.regularHours) + Number(l.overtimeHours), 0) }));
  }

  async findOne(organizationId: string, id: string) {
    const run = await this.prisma.payRun.findUnique({ where: { id }, include });
    if (!run) throw new NotFoundException('Pay run not found');
    await this.assertCompanyAccess(run.companyId, organizationId);
    if (run.status === 'SAMPLE') throw new NotFoundException('Sample statements are available in payslips only');
    return run;
  }
}
