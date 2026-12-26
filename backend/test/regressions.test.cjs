const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PayrollCalculationService } = require('../dist/payroll/payroll-calculation.service');
const { parseDate } = require('../dist/date');
const { validateEnvironment } = require('../dist/config');
const { validateSync } = require('class-validator');
const { plainToInstance } = require('class-transformer');
const { CreateEmployeeDto } = require('../dist/employee/dto/employee.dto');
const { PaymentDto } = require('../dist/payment.dto');
const engine = new PayrollCalculationService();
// Synthetic rules exercise accounting invariants, not statutory compliance.
const rules = { cppExemption: 3500, cppRate: .0595, cppMaximumPensionable: 70000, cppMaximumEmployee: 3956.75, cpp2Rate: .04, cpp2MaximumPensionable: 80000, cpp2MaximumEmployee: 400, eiRate: .0164, eiMaximumEmployee: 1100, federalBasicAmount: 16000, provincialBasicAmount: 12000, federalTaxBrackets: [{ limit: 50000, rate: .14 }, { limit: null, rate: .20 }], provincialTaxBrackets: [{ limit: null, rate: .05 }] };
const employee = { id: 'test', payType: 'HOURLY', payFrequency: 'BI_WEEKLY', hourlyRate: 23.73, td1Federal: 0, td1Provincial: 0 };
const calc = (extra = {}, r = rules) => engine.calculate([{ employee, regularHours: 80, overtimeHours: 3.25, ...extra }], 'BI_WEEKLY', r)[0];
const cents = x => Math.round(x * 100);

test('invalid calendar dates and timestamp inputs are rejected', () => {
  for (const date of ['2026-02-30', '2026-13-01', 'not-a-date', '2026-01-01T01:00:00Z', undefined]) assert.throws(() => parseDate(date));
  assert.equal(parseDate('2024-02-29').toISOString(), '2024-02-29T00:00:00.000Z');
});
test('startup rejects weak JWT secrets and invalid database/port configuration', () => {
  assert.throws(() => validateEnvironment({ DATABASE_URL: 'postgresql://localhost/test', JWT_SECRET: 'short' }));
  assert.throws(() => validateEnvironment({ DATABASE_URL: 'bad', JWT_SECRET: 'a'.repeat(32) }));
  assert.throws(() => validateEnvironment({ DATABASE_URL: 'postgresql://localhost/test', JWT_SECRET: 'a'.repeat(32), PORT: 0 }));
});
test('rounded deduction components reconcile exactly with totals and net pay', () => {
  const line = calc();
  assert.equal(cents(line.totalDeductions), ['cppEmployee','cpp2Employee','eiEmployee','federalTax','provincialTax'].reduce((sum,k) => sum + cents(line[k]), 0));
  assert.equal(cents(line.netPay), cents(line.grossPay) - cents(line.totalDeductions));
  assert.equal(cents(line.totalEmployerContributions), ['cppEmployer','cpp2Employer','eiEmployer'].reduce((sum,k) => sum + cents(line[k]), 0));
});
test('annual CPP and EI caps use actual year-to-date deductions', () => {
  const line = calc({ ytd: { gross: 60000, cpp: rules.cppMaximumEmployee - 2, cpp2: 0, ei: rules.eiMaximumEmployee - 1 } });
  assert.equal(line.cppEmployee, 2); assert.equal(line.eiEmployee, 1); assert.equal(line.eiEmployer, 1.4);
  const capped = calc({ ytd: { gross: 90000, cpp: rules.cppMaximumEmployee, cpp2: rules.cpp2MaximumEmployee, ei: rules.eiMaximumEmployee } });
  assert.equal(capped.cppEmployee + capped.cpp2Employee + capped.eiEmployee, 0);
});
test('CPP2 starts at the annual earnings threshold', () => {
  assert.equal(calc().cpp2Employee, 0);
  const line = calc({ regularHours: 80, overtimeHours: 0, ytd: { gross: 69500, cpp: 3900, cpp2: 0, ei: 1000 } });
  assert.equal(line.cpp2Employee, Number(((line.grossPay - 500) * .04).toFixed(2)));
});
test('salary uses the run frequency and unsupported commission earnings fail explicitly', () => {
  assert.equal(calc({ employee: { ...employee, payType: 'SALARY', salaryRate: 52000, payFrequency: 'MONTHLY' } }).grossPay, 2000);
  assert.throws(() => calc({ employee: { ...employee, payType: 'COMMISSION' } }));
  assert.throws(() => calc({ employee: { ...employee, payType: 'MIXED' } }));
});
test('negative and non-finite hours are rejected', () => {
  for (const n of [-1, NaN, Infinity]) assert.throws(() => calc({ regularHours: n }));
});
test('personal credits reduce tax after applying the progressive brackets', () => {
  const r = { ...rules, cppRate: 0, cpp2Rate: 0, eiRate: 0, federalBasicAmount: 10000 };
  const line = calc({ employee: { ...employee, payType: 'SALARY', salaryRate: 52000 }, overtimeHours: 0 }, r);
  assert.equal(line.federalTax, Number(((50000 * .14 + 2000 * .2 - 10000 * .14) / 26).toFixed(2)));
});
test('employee and payment DTOs enforce financial input constraints', () => {
  const dto = plainToInstance(CreateEmployeeDto, { companyId:'c', sin:'123', firstName:'A', lastName:'B', province:'ZZ', hireDate:'2026-02-30', payType:'HOURLY', payFrequency:'BI_WEEKLY', hourlyRate:-1 });
  const properties = validateSync(dto).map(e => e.property);
  for (const property of ['sin','province','hireDate','hourlyRate']) assert(properties.includes(property));
  assert(validateSync(plainToInstance(PaymentDto, { paymentMethod:'anything' })).length);
});

test('malformed tax brackets and invalid rule values fail before calculation', () => {
  for(const brackets of [[], [{limit:null,rate:-1}], [{limit:100,rate:.1}], [{limit:100,rate:.1},{limit:50,rate:.2},{limit:null,rate:.3}]]) assert.throws(()=>calc({}, {...rules,federalTaxBrackets:brackets}));
  assert.throws(()=>calc({}, {...rules,cppRate:NaN}));
});
