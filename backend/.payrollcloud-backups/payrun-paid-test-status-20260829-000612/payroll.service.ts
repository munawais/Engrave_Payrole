import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import {
  EmployeePayInput,
  PayrollCalculationService,
  PayrollCalculationRules,
} from './payroll-calculation.service';
import { CreatePayRunDto } from './dto/create-payrun.dto';
import { PayrollRulesService } from '../payroll-rules/payroll-rules.service';

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculationService: PayrollCalculationService,
    private readonly payrollRulesService: PayrollRulesService,
  ) {}

  private rulesConfig(rules: any): PayrollCalculationRules {
    return {
      cppExemption: Number(rules.cppExemption),
      cppRate: Number(rules.cppRate),
      cppMaximumPensionable: Number(rules.cppMaximumPensionable),
      cppMaximumEmployee: Number(rules.cppMaximumEmployee),
      cpp2Rate: Number(rules.cpp2Rate),
      cpp2MaximumPensionable: Number(rules.cpp2MaximumPensionable),
      cpp2MaximumEmployee: Number(rules.cpp2MaximumEmployee),
      eiRate: Number(rules.eiRate),
      eiMaximumEmployee: Number(rules.eiMaximumEmployee),
      federalBasicAmount: Number(rules.federalBasicAmount),
      provincialBasicAmount: Number(rules.provincialBasicAmount),
      federalTaxBrackets: rules.federalTaxBrackets as PayrollCalculationRules['federalTaxBrackets'],
      provincialTaxBrackets: rules.provincialTaxBrackets as PayrollCalculationRules['provincialTaxBrackets'],
    };
  }

  private async getEmployeeHours(employeeId: string, start: Date, end: Date, hireDate: Date) {
    const effectiveStart = hireDate > start ? hireDate : start;
    const periodTotal = await this.prisma.payPeriodHours.findFirst({
      where: { employeeId, payPeriodStart: { lte: start }, payPeriodEnd: { gte: end } },
    });
    if (periodTotal) {
      return { regularHours: Number(periodTotal.regularHours), overtimeHours: Number(periodTotal.overtimeHours) };
    }
    const entries = await this.prisma.timeEntry.findMany({
      where: { employeeId, workDate: { gte: effectiveStart, lte: end }, status: 'APPROVED' },
    });
    return {
      regularHours: entries.reduce((sum, entry) => sum + Number(entry.regularHours), 0),
      overtimeHours: entries.reduce((sum, entry) => sum + Number(entry.overtimeHours), 0),
    };
  }

  async create(dto: CreatePayRunDto, userId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: dto.companyId } });
    if (!company) throw new NotFoundException(`Company ${dto.companyId} not found`);
    if (company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this company');

    const start = new Date(dto.payPeriodStart);
    const end = new Date(dto.payPeriodEnd);
    const payDate = new Date(dto.payDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || Number.isNaN(payDate.getTime()) || start > end || payDate < end) {
      throw new BadRequestException('Valid pay-period start, end, and pay date are required.');
    }

    const activeEmployees = await this.prisma.employee.findMany({
      where: { companyId: dto.companyId, isActive: true, terminationDate: null, hireDate: { lte: end } },
    });
    const selected = [...new Set(dto.employeeIds ?? [])];
    const employees = selected.length ? activeEmployees.filter((e) => selected.includes(e.id)) : activeEmployees;
    if (!employees.length) throw new BadRequestException('At least one eligible employee must be included in the pay run.');
    if (selected.length && employees.length !== selected.length) throw new BadRequestException('One or more selected employees do not belong to this company or are inactive.');

    const payRun = await this.prisma.payRun.create({
      data: {
        name: dto.name,
        payPeriodStart: start,
        payPeriodEnd: end,
        payDate,
        status: 'DRAFT',
        frequency: dto.frequency,
        totalGross: 0,
        totalDeductions: 0,
        totalNet: 0,
        totalEmployerContributions: 0,
        companyId: dto.companyId,
        createdBy: userId,
      },
    });

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let totalEmployerContributions = 0;

    for (const employee of employees) {
      const rules = await this.payrollRulesService.getRulesForProvince(employee.province, start);
      const hours = await this.getEmployeeHours(employee.id, start, end, employee.hireDate);
      const result = this.calculationService.calculate([{ employee, ...hours }], dto.frequency, this.rulesConfig(rules))[0];
      await this.prisma.payRunLine.create({
        data: {
          payRunId: payRun.id,
          employeeId: employee.id,
          ruleSetId: rules.id,
          regularHours: hours.regularHours,
          overtimeHours: hours.overtimeHours,
          ...result,
        },
      });
      totalGross += result.grossPay;
      totalDeductions += result.totalDeductions;
      totalNet += result.netPay;
      totalEmployerContributions += result.totalEmployerContributions;
    }

    await this.prisma.payRun.update({ where: { id: payRun.id }, data: { totalGross, totalDeductions, totalNet, totalEmployerContributions } });
    return this.getPayRunWithLines(payRun.id, organizationId);
  }

  async calculate(payRunId: string, organizationId: string) {
    const payRun = await this.prisma.payRun.findUnique({ where: { id: payRunId }, include: { lines: { include: { employee: true, ruleSet: true } } } });
    if (!payRun) throw new NotFoundException(`PayRun ${payRunId} not found`);
    await this.assertCompanyAccess(payRun.companyId, organizationId);

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let totalEmployerContributions = 0;

    for (const line of payRun.lines) {
      const rules = line.ruleSet ?? await this.payrollRulesService.getRulesForProvince(line.employee.province, payRun.payPeriodStart);
      const hours = await this.getEmployeeHours(line.employeeId, payRun.payPeriodStart, payRun.payPeriodEnd, line.employee.hireDate);
      const result = this.calculationService.calculate([{ employee: line.employee, ...hours }], payRun.frequency, this.rulesConfig(rules))[0];
      await this.prisma.payRunLine.update({ where: { id: line.id }, data: { ruleSetId: rules.id, regularHours: hours.regularHours, overtimeHours: hours.overtimeHours, ...result } });
      totalGross += result.grossPay;
      totalDeductions += result.totalDeductions;
      totalNet += result.netPay;
      totalEmployerContributions += result.totalEmployerContributions;
    }

    await this.prisma.payRun.update({ where: { id: payRunId }, data: { status: 'CALCULATED', totalGross, totalDeductions, totalNet, totalEmployerContributions } });
    return this.getPayRunWithLines(payRunId, organizationId);
  }

  async findAll(organizationId: string) {
    const companies = await this.prisma.company.findMany({ where: { organizationId }, select: { id: true } });
    return this.prisma.payRun.findMany({ where: { companyId: { in: companies.map((company) => company.id) } }, include: { company: true, lines: { include: { employee: true, ruleSet: true } } }, orderBy: { payDate: 'desc' } });
  }

  async findOne(organizationId: string, id: string) {
    return this.getPayRunWithLines(id, organizationId);
  }

  private async assertCompanyAccess(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company || company.organizationId !== organizationId) throw new ForbiddenException('You do not have access to this company');
  }

  private async getPayRunWithLines(id: string, organizationId: string) {
    const payRun = await this.prisma.payRun.findUnique({ where: { id }, include: { company: true, lines: { include: { employee: true, ruleSet: true } } } });
    if (!payRun) throw new NotFoundException(`PayRun ${id} not found`);
    await this.assertCompanyAccess(payRun.companyId, organizationId);
    return payRun;
  }

async finalize(payRunId: string, userId: string, organizationId: string) {
const payRun = await this.prisma.payRun.findUnique({
where: { id: payRunId },
include: { lines: { include: { employee: true, ruleSet: true } } },
});

if (!payRun) throw new NotFoundException(`PayRun ${payRunId} not found`);
await this.assertCompanyAccess(payRun.companyId, organizationId);

if (payRun.status !== 'CALCULATED') {
throw new BadRequestException('Only a calculated pay run can be finalized.');
}

await this.prisma.payRun.update({
where: { id: payRunId },
data: {
status: 'FINALIZED',
finalizedAt: new Date(),
finalizedBy: userId,
},
});

return this.getPayRunWithLines(payRunId, organizationId);
}}
