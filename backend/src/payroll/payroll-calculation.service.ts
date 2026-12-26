import { BadRequestException, Injectable } from '@nestjs/common';
import { Employee, PayFrequency, PayType } from '@prisma/client';

export interface EmployeePayInput {
  employee: Employee;
  regularHours: number;
  overtimeHours: number;
  ytd?: { gross: number; cpp: number; cpp2: number; ei: number };
}

export interface PayrollCalculationRules {
  cppExemption: number;
  cppRate: number;
  cppMaximumPensionable: number;
  cppMaximumEmployee: number;
  cpp2Rate: number;
  cpp2MaximumPensionable: number;
  cpp2MaximumEmployee: number;
  eiRate: number;
  eiMaximumEmployee: number;
  federalBasicAmount: number;
  provincialBasicAmount: number;
  federalTaxBrackets: Array<{ limit: number | null; rate: number }>;
  provincialTaxBrackets: Array<{ limit: number | null; rate: number }>;
}

@Injectable()
export class PayrollCalculationService {
  calculate(inputs: EmployeePayInput[], frequency: PayFrequency, rules: PayrollCalculationRules) {
    const periods = this.periods(frequency);
    for (const [key, value] of Object.entries(rules)) {
      if (key.endsWith('Brackets')) continue;
      if (!Number.isFinite(value) || Number(value) < 0) throw new BadRequestException('Payroll rule values must be finite and nonnegative');
    }
    for (const brackets of [rules.federalTaxBrackets, rules.provincialTaxBrackets]) {
      if (!Array.isArray(brackets) || !brackets.length || brackets[brackets.length - 1].limit !== null) throw new BadRequestException('Tax brackets must end with an unlimited bracket');
      let previous = 0;
      for (let i = 0; i < brackets.length; i++) {
        const bracket = brackets[i];
        if (!Number.isFinite(bracket.rate) || bracket.rate < 0 || bracket.rate > 1 || (bracket.limit === null ? i !== brackets.length - 1 : !Number.isFinite(bracket.limit) || bracket.limit <= previous)) throw new BadRequestException('Tax brackets must be ordered with valid rates');
        previous = bracket.limit ?? Infinity;
      }
    }
    return inputs.map(({ employee, regularHours, overtimeHours, ytd = { gross: 0, cpp: 0, cpp2: 0, ei: 0 } }) => {
      const gross = this.money(this.gross(employee, regularHours, overtimeHours, periods));
      const { cpp, cpp2 } = this.cpp(gross, periods, rules, ytd);
      const ei = this.money(Math.max(0, Math.min(gross * rules.eiRate, rules.eiMaximumEmployee - ytd.ei)));
      const annual = gross * periods;
      const federalClaim = Number(employee.td1Federal) || rules.federalBasicAmount;
      const provincialClaim = Number(employee.td1Provincial) || rules.provincialBasicAmount;
      const federal = this.money(Math.max(0, this.tax(annual, rules.federalTaxBrackets) - federalClaim * rules.federalTaxBrackets[0].rate) / periods);
      const provincial = this.money(Math.max(0, this.tax(annual, rules.provincialTaxBrackets) - provincialClaim * rules.provincialTaxBrackets[0].rate) / periods);
      const deductions = cpp + cpp2 + ei + federal + provincial;
      const eiEmployer = this.money(ei * 1.4);
      return {
        employeeId: employee.id,
        grossPay: this.money(gross),
        cppEmployee: this.money(cpp),
        cpp2Employee: this.money(cpp2),
        eiEmployee: this.money(ei),
        cppEmployer: this.money(cpp),
        cpp2Employer: this.money(cpp2),
        eiEmployer: this.money(eiEmployer),
        totalEmployerContributions: this.money(cpp + cpp2 + eiEmployer),
        federalTax: this.money(federal),
        provincialTax: this.money(provincial),
        totalDeductions: this.money(deductions),
        netPay: this.money(Math.max(0, gross - deductions)),
      };
    });
  }

  private gross(employee: Employee, regular: number, overtime: number, periods: number) {
    if (![regular, overtime].every(n => Number.isFinite(n) && n >= 0)) throw new BadRequestException('Hours must be nonnegative finite numbers');
    if (employee.payType === PayType.COMMISSION || employee.payType === PayType.MIXED) throw new BadRequestException('Commission and mixed earnings require explicit earnings amounts and are not supported yet');
    if (employee.payType === PayType.SALARY) return Number(employee.salaryRate ?? 0) / periods;
    const rate = Number(employee.hourlyRate ?? 0);
    if (!Number.isFinite(rate) || rate < 0) throw new BadRequestException('Hourly rate must be nonnegative');
    return regular * rate + overtime * rate * 1.5;
  }

  private cpp(gross: number, periods: number, rules: PayrollCalculationRules, ytd: { gross: number; cpp: number; cpp2: number }) {
    const pensionable = Math.max(0, gross - rules.cppExemption / periods);
    const cpp = Math.min(pensionable * rules.cppRate, Math.max(0, rules.cppMaximumEmployee - ytd.cpp));
    const firstCeiling = rules.cppMaximumPensionable;
    const secondCeiling = rules.cpp2MaximumPensionable;
    const cpp2 = Math.min(Math.max(0, Math.min(ytd.gross + gross, secondCeiling) - Math.max(ytd.gross, firstCeiling)) * rules.cpp2Rate, Math.max(0, rules.cpp2MaximumEmployee - ytd.cpp2));
    return { cpp: this.money(Math.max(0, cpp)), cpp2: this.money(Math.max(0, cpp2)) };
  }

  private tax(income: number, brackets: Array<{ limit: number | null; rate: number }>) {
    if (!brackets?.length) throw new BadRequestException('Selected payroll rules have no tax brackets.');
    let result = 0;
    let previous = 0;
    for (const bracket of brackets) {
      const limit = bracket.limit ?? Infinity;
      if (income <= previous) break;
      result += (Math.min(income, limit) - previous) * bracket.rate;
      previous = limit;
    }
    return result;
  }

  private money(value: number) { return Number(value.toFixed(2)); }

  private periods(frequency: PayFrequency) {
    switch (frequency) {
      case PayFrequency.DAILY: return 365;
      case PayFrequency.WEEKLY: return 52;
      case PayFrequency.BI_WEEKLY: return 26;
      case PayFrequency.SEMI_MONTHLY: return 24;
      case PayFrequency.MONTHLY: return 12;
      default: throw new BadRequestException('Invalid pay frequency');
    }
  }
}
