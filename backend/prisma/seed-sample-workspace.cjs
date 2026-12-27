const { PrismaClient, Prisma } = require('@prisma/client');
const bcrypt = require('bcrypt');
const { createHash } = require('node:crypto');

const PERIODS = [
  ['2026-11-01', '2026-11-14', '2026-11-15'],
  ['2026-11-15', '2026-11-28', '2026-11-29'],
  ['2026-11-29', '2026-12-12', '2026-12-13'],
];
// Illustrative fixtures, not statutory deduction calculations or actual payments.
const EMPLOYEES = [
  { firstName: 'Ava', lastName: 'Chen', sin: '900000001', payType: 'HOURLY', hourlyRate: 28, regularHours: 80, overtimeHours: 2, grossPay: 2324, cppEmployee: 130, eiEmployee: 38, federalTax: 190, provincialTax: 66 },
  { firstName: 'Noah', lastName: 'Williams', sin: '900000019', payType: 'HOURLY', hourlyRate: 34.5, regularHours: 76, overtimeHours: 0, grossPay: 2622, cppEmployee: 145, eiEmployee: 43, federalTax: 240, provincialTax: 75 },
  { firstName: 'Mia', lastName: 'Patel', sin: '900000027', payType: 'SALARY', salaryRate: 78000, regularHours: 80, overtimeHours: 0, grossPay: 3000, cppEmployee: 160, eiEmployee: 49, federalTax: 310, provincialTax: 105 },
  { firstName: 'Sofia', lastName: 'Laurent', sin: '900000043', payType: 'SALARY', salaryRate: 91000, regularHours: 80, overtimeHours: 0, grossPay: 3500, cppEmployee: 190, eiEmployee: 57, federalTax: 400, provincialTax: 140 },
];
const date = value => new Date(`${value}T00:00:00.000Z`);

function sampleId(seedKey, name) {
  const hex = createHash('sha256').update(`engrave-on-hosted-sample:${seedKey}:${name}`).digest('hex').slice(0, 32).split('');
  hex[12] = '4'; hex[16] = '8';
  const value = hex.join('');
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function readSeedConfig(env = process.env) {
  let url;
  try { url = new URL(env.DATABASE_URL || ''); } catch { throw new Error('DATABASE_URL must contain your direct PostgreSQL connection URL'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.password) throw new Error('Use a password-authenticated PostgreSQL connection URL');
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  if (!env.SAMPLE_DATABASE_HOST || env.SAMPLE_DATABASE_HOST.toLowerCase() !== url.hostname.toLowerCase()) throw new Error('SAMPLE_DATABASE_HOST must exactly match the hostname in DATABASE_URL');
  if (!env.SAMPLE_DATABASE_NAME || env.SAMPLE_DATABASE_NAME !== databaseName) throw new Error('SAMPLE_DATABASE_NAME must exactly match the database name in DATABASE_URL');
  const seedKey = env.SAMPLE_SEED_KEY || 'demo-v1';
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(seedKey)) throw new Error('SAMPLE_SEED_KEY must contain 1–48 lowercase letters, digits or hyphens');
  const email = (value, name) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new Error(`${name} must be a valid login email`);
    return normalized;
  };
  const adminEmail = email(env.SAMPLE_ADMIN_EMAIL || env.ADMIN_EMAIL, 'ADMIN_EMAIL or SAMPLE_ADMIN_EMAIL');
  const customerEmail = email(env.SAMPLE_CUSTOMER_EMAIL, 'SAMPLE_CUSTOMER_EMAIL');
  if (adminEmail === customerEmail) throw new Error('Use different admin and customer login emails');
  for (const name of ['ADMIN_PASSWORD', 'SAMPLE_ADMIN_PASSWORD', 'SAMPLE_CUSTOMER_PASSWORD']) {
    if (env[name] && (env[name].length < 16 || /REPLACE_WITH|PASTE_|CHOOSE_/i.test(env[name]))) throw new Error(`${name} must contain a private password of at least 16 characters`);
  }
  return {
    databaseUrl: env.DATABASE_URL, databaseHost: url.hostname, databaseName, seedKey,
    adminEmail, customerEmail, adminPassword: env.SAMPLE_ADMIN_PASSWORD || env.ADMIN_PASSWORD || '', customerPassword: env.SAMPLE_CUSTOMER_PASSWORD || '',
  };
}

function seedPlan(config) {
  return {
    databaseHost: config.databaseHost,
    databaseName: config.databaseName,
    seedKey: config.seedKey,
    workspaceId: sampleId(config.seedKey, 'workspace'),
    admin: { email: config.adminEmail, role: 'PLATFORM_ADMIN', action: 'Reuse an active existing platform admin, or create one with a private password' },
    customer: { email: config.customerEmail, role: 'ADMIN', action: 'Create only in the isolated sample workspace; preserve credentials on reruns' },
    company: 'Engrave On Sample Company (SAMPLE)',
    employees: EMPLOYEES.map((employee, index) => ({ name: `${employee.firstName} ${employee.lastName}`, number: `SAMPLE-${String(index + 1).padStart(3, '0')}` })),
    payrollHistory: { status: 'SAMPLE', periods: PERIODS.map(([start, end, payDate]) => ({ start, end, payDate })), payslipsPerEmployee: PERIODS.length, totalPayslips: EMPLOYEES.length * PERIODS.length },
    existingRecords: 'No existing records, passwords, tax rules or financial amounts are updated or deleted',
    backendEnvironment: { SAMPLE_WORKSPACE_IDS: sampleId(config.seedKey, 'workspace') },
  };
}

function assertFields(record, expected, label) {
  for (const [key, value] of Object.entries(expected)) {
    const normalize = input => input instanceof Date ? input.toISOString() : String(input);
    if (normalize(record[key]) !== normalize(value)) throw new Error(`Refusing to overwrite a conflicting ${label}; existing data was preserved`);
  }
}

async function createOnly(model, id, data, expected, label, uniqueWhere) {
  const existing = await model.findUnique({ where: { id } });
  if (existing) {
    assertFields(existing, expected, label);
    return { record: existing, created: false };
  }
  if (uniqueWhere && await model.findUnique({ where: uniqueWhere })) throw new Error(`The requested ${label} already belongs to another record; existing data was preserved`);
  return { record: await model.create({ data: { id, ...data } }), created: true };
}

function lineAmounts(spec) {
  const decimal = value => new Prisma.Decimal(value);
  const totalDeductions = ['cppEmployee', 'eiEmployee', 'federalTax', 'provincialTax'].reduce((sum, key) => sum.add(spec[key]), decimal(0));
  const eiEmployer = decimal(spec.eiEmployee).mul('1.4').toDecimalPlaces(2);
  return {
    regularHours: spec.regularHours, overtimeHours: spec.overtimeHours,
    grossPay: decimal(spec.grossPay), cppEmployee: decimal(spec.cppEmployee), cpp2Employee: decimal(0), eiEmployee: decimal(spec.eiEmployee),
    federalTax: decimal(spec.federalTax), provincialTax: decimal(spec.provincialTax), totalDeductions,
    netPay: decimal(spec.grossPay).sub(totalDeductions), cppEmployer: decimal(spec.cppEmployee), cpp2Employer: decimal(0), eiEmployer,
    totalEmployerContributions: decimal(spec.cppEmployee).add(eiEmployer),
  };
}

async function seedSampleWorkspace(prisma, config) {
  // Revalidate the exact target for callers as well as the command-line entry point.
  config = readSeedConfig({ DATABASE_URL: config.databaseUrl, SAMPLE_DATABASE_HOST: config.databaseHost, SAMPLE_DATABASE_NAME: config.databaseName, SAMPLE_SEED_KEY: config.seedKey,
    SAMPLE_ADMIN_EMAIL: config.adminEmail, SAMPLE_CUSTOMER_EMAIL: config.customerEmail, SAMPLE_ADMIN_PASSWORD: config.adminPassword, SAMPLE_CUSTOMER_PASSWORD: config.customerPassword });
  const id = name => sampleId(config.seedKey, name);
  const workspaceId = id('workspace');
  const adminHash = config.adminPassword ? await bcrypt.hash(config.adminPassword, 12) : null;
  const customerHash = config.customerPassword ? await bcrypt.hash(config.customerPassword, 12) : null;
  return prisma.$transaction(async tx => {
    let admin = await tx.user.findUnique({ where: { email: config.adminEmail }, include: { organization: true } });
    let adminCreated = false;
    if (admin) {
      if (admin.role !== 'PLATFORM_ADMIN' || !admin.isActive || !admin.organization.isActive) throw new Error('SAMPLE_ADMIN_EMAIL belongs to an inactive account or a non-platform-admin account; no role was changed');
    } else {
      if (!adminHash) throw new Error('SAMPLE_ADMIN_PASSWORD is required when creating a new platform administrator');
      const slug = `engrave-on-sample-admin-${config.seedKey}`;
      const platform = await createOnly(tx.organization, id('platform'), { name: 'Engrave On Sample Administration', slug }, { slug }, 'platform organization', { slug });
      const result = await createOnly(tx.user, id('admin'), {
        email: config.adminEmail, passwordHash: adminHash, firstName: 'Sample', lastName: 'Administrator', role: 'PLATFORM_ADMIN', organizationId: platform.record.id, mustChangePassword: true,
      }, { email: config.adminEmail, role: 'PLATFORM_ADMIN', organizationId: platform.record.id }, 'platform administrator', { email: config.adminEmail });
      admin = result.record;
      adminCreated = result.created;
    }

    const slug = `engrave-on-sample-${config.seedKey}`;
    const workspace = await createOnly(tx.organization, workspaceId, { name: 'Engrave On Sample Workspace', slug, plan: 'demo' }, { slug, plan: 'demo' }, 'sample workspace', { slug });
    const existingCustomer = await tx.user.findUnique({ where: { id: id('customer') } });
    if (!existingCustomer && !customerHash) throw new Error('SAMPLE_CUSTOMER_PASSWORD is required when creating the customer account');
    const customerResult = await createOnly(tx.user, id('customer'), {
      email: config.customerEmail, passwordHash: customerHash, firstName: 'Sample', lastName: 'Customer', role: 'ADMIN', organizationId: workspaceId, invitedByUserId: admin.id, mustChangePassword: true,
    }, { role: 'ADMIN', organizationId: workspaceId }, 'sample customer', { email: config.customerEmail });
    const customer = customerResult.record;
    const company = (await createOnly(tx.company, id('company'), {
      name: 'Engrave On Sample Company (SAMPLE)', legalName: 'Engrave On Sample Company (SAMPLE)', province: 'BC', address: 'Demonstration data only', organizationId: workspaceId,
    }, { organizationId: workspaceId }, 'sample company')).record;
    await createOnly(tx.companyMembership, id('membership'), {
      companyId: company.id, userId: customer.id, role: 'OWNER', isOwner: true, canManageRoles: true, canViewPayslips: true, assignedByUserId: admin.id,
    }, { companyId: company.id, userId: customer.id, role: 'OWNER' }, 'sample company membership', { userId_companyId: { userId: customer.id, companyId: company.id } });

    const employees = [];
    for (const [index, spec] of EMPLOYEES.entries()) {
      const employeeNumber = `SAMPLE-${String(index + 1).padStart(3, '0')}`;
      const employee = (await createOnly(tx.employee, id(`employee-${index}`), {
        employeeNumber, firstName: spec.firstName, lastName: spec.lastName, sin: spec.sin, province: 'BC', companyId: company.id,
        payType: spec.payType, ...(spec.hourlyRate ? { hourlyRate: spec.hourlyRate } : {}), ...(spec.salaryRate ? { salaryRate: spec.salaryRate } : {}),
        payFrequency: 'BI_WEEKLY', hireDate: date('2024-01-01'),
      }, { companyId: company.id, employeeNumber }, 'sample employee', { companyId_employeeNumber: { companyId: company.id, employeeNumber } })).record;
      employees.push(employee);
    }

    const sampleRunIds = [];
    const sampleLineIds = [];
    const amounts = EMPLOYEES.map(lineAmounts);
    const sum = key => amounts.reduce((total, line) => total.add(line[key]), new Prisma.Decimal(0));
    for (const [periodIndex, [start, end, payDate]] of PERIODS.entries()) {
      const runId = id(`run-${periodIndex}`);
      const runFields = { companyId: company.id, status: 'SAMPLE', frequency: 'BI_WEEKLY', payPeriodStart: date(start), payPeriodEnd: date(end), payDate: date(payDate) };
      await createOnly(tx.payRun, runId, {
        ...runFields, name: `SAMPLE — illustrative payroll ${start} to ${end}`, createdBy: customer.id,
        totalGross: sum('grossPay'), totalDeductions: sum('totalDeductions'), totalNet: sum('netPay'), totalEmployerContributions: sum('totalEmployerContributions'),
      }, runFields, 'sample payroll period');
      sampleRunIds.push(runId);
      for (const [index, employee] of employees.entries()) {
        const lineId = id(`line-${periodIndex}-${index}`);
        await createOnly(tx.payRunLine, lineId, {
          payRunId: runId, employeeId: employee.id, ...amounts[index],
          payslipSnapshot: { companyName: company.name, companyAddress: 'Demonstration data only', employeeName: `${EMPLOYEES[index].firstName} ${EMPLOYEES[index].lastName}`,
            employeeNumber: employee.employeeNumber, province: 'BC', payType: EMPLOYEES[index].payType, hourlyRate: EMPLOYEES[index].hourlyRate ? String(EMPLOYEES[index].hourlyRate) : null,
            salaryRate: EMPLOYEES[index].salaryRate ? String(EMPLOYEES[index].salaryRate) : null },
        }, { payRunId: runId, employeeId: employee.id }, 'sample payslip', { payRunId_employeeId: { payRunId: runId, employeeId: employee.id } });
        sampleLineIds.push(lineId);
      }
    }
    await createOnly(tx.auditEvent, id('audit'), {
      organizationId: workspaceId, actorUserId: admin.id, action: 'SAMPLE_WORKSPACE_SEEDED', entityType: 'Organization', entityId: workspaceId,
      afterData: { sampleData: true, employeeCount: 4, payrollStatus: 'SAMPLE', periodCount: 3, payslipCount: 12, seedKey: config.seedKey },
    }, { organizationId: workspaceId, action: 'SAMPLE_WORKSPACE_SEEDED' }, 'sample seed audit');
    return { workspaceId, platformId: admin.organizationId, companyId: company.id, employeeIds: employees.map(employee => employee.id), sampleRunIds, sampleLineIds,
      admin: { id: admin.id, email: admin.email, created: adminCreated }, customer: { id: customer.id, email: customer.email, created: customerResult.created } };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply') || args.length > 1) throw new Error('Run without arguments to preview, or pass --apply to create the sample workspace');
  const config = readSeedConfig();
  console.log(JSON.stringify(seedPlan(config), null, 2));
  if (!args.includes('--apply')) {
    console.log('Preview only. No database connection or writes were made. Pass --apply to create this sample workspace.');
    return;
  }
  const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  try {
    const result = await seedSampleWorkspace(prisma, config);
    console.table([
      { role: 'Platform administrator', email: result.admin.email, account: result.admin.created ? 'Created; change temporary password at first login' : 'Existing account and credentials preserved' },
      { role: 'Customer / workspace administrator', email: result.customer.email, account: result.customer.created ? 'Created; change temporary password at first login' : 'Existing account and credentials preserved' },
    ]);
    console.log('Sample workspace ready: 4 employee profiles, 3 SAMPLE periods and 12 illustrative payslips.');
    console.log(`Set SAMPLE_WORKSPACE_IDS=${result.workspaceId} on the backend to display its sample history in Production. Append this ID if other sample workspaces are already configured.`);
    console.log('Existing records and passwords were preserved. No payroll was finalized or marked paid, and no tax rules were added.');
  } finally { await prisma.$disconnect(); }
}

if (require.main === module) main().catch(error => { console.error(error.code || error.errorCode || error.message); process.exitCode = 1; });
module.exports = { readSeedConfig, seedPlan, seedSampleWorkspace, sampleId, EMPLOYEES, PERIODS };
