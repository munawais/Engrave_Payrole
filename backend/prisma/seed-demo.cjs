const { PrismaClient, Prisma } = require('@prisma/client');
const bcrypt = require('bcrypt');
const { createHash } = require('node:crypto');

const DEMO_ACCOUNTS = [
  { email: 'admin@engrave.local', password: 'EngraveAdmin!2026', firstName: 'Platform', lastName: 'Admin', role: 'PLATFORM_ADMIN', label: 'Platform admin' },
  { email: 'workspace.admin@engrave.local', password: 'WorkspaceAdmin!2026', firstName: 'Maya', lastName: 'Patel', role: 'ADMIN', label: 'Workspace admin' },
  { email: 'workspace.user@engrave.local', password: 'WorkspaceUser!2026', firstName: 'Alex', lastName: 'Morgan', role: 'EMPLOYEE', label: 'Workspace user' },
  { email: 'employee@engrave.local', password: 'Employee!2026', firstName: 'Ava', lastName: 'Chen', role: 'EMPLOYEE_SELF_SERVICE', label: 'Employee' },
];
function demoId(name) {
  const hex = createHash('sha256').update(`engrave-payrole-demo:${name}`).digest('hex').slice(0, 32).split('');
  hex[12] = '4'; hex[16] = '8';
  const value = hex.join('');
  return `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}`;
}
function assertLocalDemoEnvironment() {
  const url = new URL(process.env.DATABASE_URL || '');
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Demo accounts may only be seeded into a local, non-production database');
  }
}
async function seedDemo(prisma) {
  assertLocalDemoEnvironment();
  const passwordHashes = await Promise.all(DEMO_ACCOUNTS.map(account => bcrypt.hash(account.password, 12)));
  const today = new Date();
  const periodStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() <= 14 ? 1 : 15));
  const periodEnd = new Date(periodStart.getTime() + 13 * 86400000);
  const payDate = new Date(periodEnd.getTime() + 86400000);
  return prisma.$transaction(async tx => {
    const platformId = demoId('platform-organization');
    const workspaceId = demoId('workspace-organization');
    const organizationSpecs = [
      { id: platformId, name: 'Engrave Platform Administration', slug: 'engrave-demo-platform', plan: 'demo' },
      { id: workspaceId, name: 'Engrave Demo Workspace', slug: 'engrave-demo-workspace', plan: 'demo' },
    ];
    for (const data of organizationSpecs) {
      const existing = await tx.organization.findUnique({ where: { slug: data.slug } });
      if (existing && existing.id !== data.id) throw new Error('A demo organization slug is already in use; existing data was preserved');
      await tx.organization.upsert({ where: { id: data.id }, create: data, update: {} });
    }
    const users = [];
    for (let i = 0; i < DEMO_ACCOUNTS.length; i++) {
      const account = DEMO_ACCOUNTS[i];
      const organizationId = i === 0 ? platformId : workspaceId;
      const existing = await tx.user.findUnique({ where: { email: account.email } });
      if (existing && (existing.organizationId !== organizationId || existing.id !== demoId(account.email))) throw new Error(`Reserved demo email is already in use: ${account.email}`);
      users.push(await tx.user.upsert({ where: { email: account.email }, update: {}, create: { id: demoId(account.email), email: account.email, passwordHash: passwordHashes[i], firstName: account.firstName, lastName: account.lastName, role: account.role, organizationId, mustChangePassword: false } }));
    }
    const companies = [];
    for (const [key, name] of [['lavender', 'Lavender Studio (Demo)'], ['indigo', 'Indigo Works (Demo)']]) {
      const company = await tx.company.upsert({ where: { id: demoId(key) }, create: { id: demoId(key), name, province: 'BC', organizationId: workspaceId }, update: {} });
      if (company.organizationId !== workspaceId) throw new Error('Reserved demo company ID belongs to another workspace');
      companies.push(company);
      await tx.companyMembership.upsert({ where: { userId_companyId: { userId: users[1].id, companyId: company.id } }, create: { userId: users[1].id, companyId: company.id, role: 'OWNER', isOwner: true, canManageRoles: true, assignedByUserId: users[0].id }, update: {} });
    }
    await tx.companyMembership.upsert({ where: { userId_companyId: { userId: users[2].id, companyId: companies[0].id } }, create: { userId: users[2].id, companyId: companies[0].id, role: 'PAYROLL_CLERK', assignedByUserId: users[1].id }, update: {} });
    const employeeSpecs = [
      { employeeNumber: 'DEMO-001', firstName: 'Ava', lastName: 'Chen', sin: '900000001', payType: 'HOURLY', hourlyRate: 28, regular: 80, overtime: 2 },
      { employeeNumber: 'DEMO-002', firstName: 'Noah', lastName: 'Williams', sin: '900000019', payType: 'HOURLY', hourlyRate: 34.5, regular: 76, overtime: 0 },
      { employeeNumber: 'DEMO-003', firstName: 'Mia', lastName: 'Patel', sin: '900000027', payType: 'SALARY', salaryRate: 78000, regular: 80, overtime: 0 },
      { employeeNumber: 'DEMO-004', firstName: 'Leo', lastName: 'Martin', sin: '900000035', payType: 'HOURLY', hourlyRate: 30, isActive: false, regular: 0, overtime: 0 },
      { employeeNumber: 'DEMO-005', firstName: 'Sofia', lastName: 'Laurent', sin: '900000043', payType: 'SALARY', salaryRate: 91000, regular: 80, overtime: 0 },
    ];
    const employees = [];
    for (const spec of employeeSpecs) {
      const companyId = spec.employeeNumber === 'DEMO-005' ? companies[1].id : companies[0].id;
      const { regular, overtime, ...profile } = spec;
      const employee = await tx.employee.upsert({
        where: { companyId_employeeNumber: { companyId, employeeNumber: spec.employeeNumber } },
        create: { ...profile, id: demoId(spec.employeeNumber), companyId, province: 'BC', payFrequency: 'BI_WEEKLY', hireDate: new Date('2024-01-01T00:00:00.000Z'), ...(spec.isActive === false ? { terminationDate: new Date(periodStart.getTime() - 86400000), terminationReason: 'A00: Demo contract ended' } : {}) }, update: {},
      });
      employees.push(employee);
    }
    const linkedEmployee = await tx.employee.findUnique({ where: { id: employees[0].id } });
    if (linkedEmployee.userId && linkedEmployee.userId !== users[3].id) throw new Error('Demo employee already has another linked login');
    await tx.employee.update({ where: { id: employees[0].id }, data: { userId: users[3].id } });
    await tx.companyMembership.upsert({ where: { userId_companyId: { userId: users[3].id, companyId: companies[0].id } }, create: { userId: users[3].id, companyId: companies[0].id, role: 'EMPLOYEE_SELF_SERVICE', assignedByUserId: users[1].id }, update: {} });
    const periods = [];
    for (const company of companies) {
      let period = await tx.companyPayPeriod.findFirst({ where: { companyId: company.id, isActive: true } });
      if (!period) period = await tx.companyPayPeriod.create({ data: { companyId: company.id, startDate: periodStart, endDate: periodEnd, payDate, frequency: 'BI_WEEKLY' } });
      periods.push(period);
    }
    for (let i = 0; i < employees.length; i++) {
      const employee = employees[i]; if (!employee.isActive) continue;
      const period = periods[employee.companyId === companies[0].id ? 0 : 1];
      await tx.payPeriodHours.upsert({
        where: { employeeId_payPeriodStart_payPeriodEnd: { employeeId: employee.id, payPeriodStart: period.startDate, payPeriodEnd: period.endDate } },
        create: { employeeId: employee.id, payPeriodStart: period.startDate, payPeriodEnd: period.endDate, regularHours: employeeSpecs[i].regular, overtimeHours: employeeSpecs[i].overtime, notes: 'Demo period totals — sample data only' }, update: {},
      });
    }
    const period = periods[0];
    const workDates = [];
    for (let date = new Date(period.startDate); date <= period.endDate; date.setUTCDate(date.getUTCDate() + 1)) {
      if (![0, 6].includes(date.getUTCDay())) workDates.push(new Date(date));
    }
    for (let i = 0; i < workDates.length; i++) {
      await tx.timeEntry.upsert({
        where: { employeeId_workDate: { employeeId: employees[0].id, workDate: workDates[i] } },
        create: { employeeId: employees[0].id, workDate: workDates[i], regularHours: 8, overtimeHours: i === workDates.length - 1 ? 2 : 0, status: 'APPROVED', approvedAt: new Date(), notes: 'Demo shift — sample data only' }, update: {},
      });
    }
    const payRunId = demoId(`earnings-preview:${period.startDate.toISOString()}`);
    const lines = employeeSpecs.slice(0,3).map((spec,i) => ({ employeeId: employees[i].id, regularHours: spec.regular, overtimeHours: spec.overtime, grossPay: new Prisma.Decimal(spec.payType === 'SALARY' ? spec.salaryRate / 26 : (spec.regular + spec.overtime * 1.5) * spec.hourlyRate).toDecimalPlaces(2), netPay: 0 }));
    // Gross-only DRAFT: no synthetic tax rules, deductions, finalized payroll or payments are created.
    await tx.payRun.upsert({ where: { id: payRunId }, create: { id: payRunId, name: 'Demo earnings preview — deductions not calculated', companyId: companies[0].id, createdBy: users[1].id, payPeriodStart: period.startDate, payPeriodEnd: period.endDate, payDate: period.payDate, frequency: 'BI_WEEKLY', status: 'DRAFT', totalGross: lines.reduce((sum,line) => sum.add(line.grossPay), new Prisma.Decimal(0)), lines: { create: lines } }, update: {} });
    // This sample is downloadable but never FINALIZED/PAID: accounting reports and YTD ignore it.
    const sampleRunId = demoId('sample-payslip-run');
    const existingSample = await tx.payRun.findUnique({ where: { id: sampleRunId } });
    if (existingSample && (existingSample.companyId !== companies[0].id || existingSample.status !== 'SAMPLE')) throw new Error('Reserved sample payslip ID is already in use');
    await tx.payRun.upsert({ where: { id: sampleRunId }, update: {}, create: {
      id: sampleRunId, name: 'Sample payslip — download test only', companyId: companies[0].id, createdBy: users[1].id,
      payPeriodStart: new Date('2026-11-01T00:00:00.000Z'), payPeriodEnd: new Date('2026-11-14T00:00:00.000Z'), payDate: new Date('2026-11-15T00:00:00.000Z'), frequency: 'BI_WEEKLY', status: 'SAMPLE',
      totalGross: 2324, totalDeductions: 424, totalNet: 1900, totalEmployerContributions: 183.20,
      lines: { create: {
        id: demoId('sample-payslip-line'), employeeId: employees[0].id, regularHours: 80, overtimeHours: 2,
        grossPay: 2324, cppEmployee: 130, cpp2Employee: 0, eiEmployee: 38, federalTax: 190, provincialTax: 66, totalDeductions: 424, netPay: 1900,
        cppEmployer: 130, cpp2Employer: 0, eiEmployer: 53.20, totalEmployerContributions: 183.20,
        payslipSnapshot: { companyName: 'Lavender Studio (Demo)', companyAddress: 'BC', employeeName: 'Ava Chen', employeeNumber: 'DEMO-001', province: 'BC', payType: 'HOURLY', hourlyRate: '28' },
      } },
    } });
    await tx.auditEvent.upsert({ where: { id: demoId('seed-audit') }, create: { id: demoId('seed-audit'), organizationId: workspaceId, actorUserId: users[0].id, action: 'DEMO_WORKSPACE_SEEDED', entityType: 'Organization', entityId: workspaceId, afterData: { sampleData: true } }, update: {} });
    return { workspaceId, platformId, companyIds: companies.map(company => company.id), accounts: users.map((user,i) => ({ role: DEMO_ACCOUNTS[i].label, email: user.email, newlyCreatedPassword: DEMO_ACCOUNTS[i].password })) };
  }, { timeout: 30000 });
}
if (require.main === module) {
  require('dotenv').config();
  const prisma = new PrismaClient();
  seedDemo(prisma).then(result => {
    console.log('Local demo workspace seeded. Existing accounts, passwords and records are preserved on reruns.');
    console.table(result.accounts.map(account => ({ role: account.role, email: account.email, initialPassword: account.newlyCreatedPassword })));
    console.log('Ava Chen has a SAMPLE payslip for download testing (net CAD 1,900). No live tax rules, finalized payroll or payments were seeded.');
  }).catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}
module.exports = { seedDemo, demoId, DEMO_ACCOUNTS, assertLocalDemoEnvironment };
