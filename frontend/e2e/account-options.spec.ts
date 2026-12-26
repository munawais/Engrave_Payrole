import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { PrismaClient } from '../../backend/node_modules/@prisma/client';

const requireBackend = createRequire(__filename);
const { hash } = requireBackend('../../backend/node_modules/bcrypt');
const { JwtService } = requireBackend('../../backend/node_modules/@nestjs/jwt');
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const marker = randomUUID();
const roles = ['OWNER', 'PAYROLL_CLERK', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER', 'ACCOUNTANT', 'HR_MANAGER', 'AUDITOR'] as const;
type Account = { id: string; email: string; firstName: string; lastName: string; role: string; tokenVersion: number };
const accounts: Record<string, Account> = {};
let organizationId: string, firstCompanyId: string, secondCompanyId: string, employeeId: string;
const start = new Date().toISOString().slice(0, 10);
const end = new Date(Date.parse(start) + 13 * 86400000).toISOString().slice(0, 10);
const payDate = end;
const interruption = new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10);
const year = Number(payDate.slice(0, 4));

test.beforeAll(async () => {
  const org = await db.organization.create({ data: { name: 'Account option test workspace', slug: `options-${marker}` } });
  organizationId = org.id;
  const passwordHash = await hash('AccountOptionPassword123!', 12);
  for (const role of [...roles, 'PLATFORM_ADMIN', 'EMPLOYEE_SELF_SERVICE']) {
    accounts[role] = await db.user.create({ data: { organizationId, firstName: role === 'OWNER' ? 'Options' : role, lastName: 'Tester', email: `options-${role.toLowerCase()}-${marker}@example.test`, passwordHash, role: role === 'OWNER' ? 'ADMIN' : role === 'PLATFORM_ADMIN' || role === 'EMPLOYEE_SELF_SERVICE' ? role : 'EMPLOYEE' } });
  }
  for (const [name, createdAt] of [['First options company', '2026-01-01'], ['Second options company', '2026-02-01']]) {
    const company = await db.company.create({ data: { name, province: 'BC', organizationId, createdAt: new Date(createdAt), memberships: { create: roles.map(role => ({ userId: accounts[role].id, role, isOwner: role === 'OWNER', canManageRoles: role === 'OWNER' })) } } });
    if (!firstCompanyId) firstCompanyId = company.id; else secondCompanyId = company.id;
    const employee = await db.employee.create({ data: { firstName: company.id === firstCompanyId ? 'Audit' : 'Other', lastName: 'Employee', employeeNumber: 'OPT-001', sin: '046454286', province: 'BC', hireDate: new Date(`${start.slice(0, 4)}-01-01`), companyId: company.id, payType: 'HOURLY', payFrequency: 'BI_WEEKLY', hourlyRate: 25, ...(company.id === firstCompanyId ? { userId: accounts.EMPLOYEE_SELF_SERVICE.id } : {}) } });
    if (company.id === firstCompanyId) employeeId = employee.id;
    await db.companyPayPeriod.create({ data: { companyId: company.id, startDate: new Date(start), endDate: new Date(end), payDate: new Date(payDate), frequency: 'BI_WEEKLY', isActive: true } });
    await db.payPeriodHours.create({ data: { employeeId: employee.id, payPeriodStart: new Date(start), payPeriodEnd: new Date(end), regularHours: 80, overtimeHours: 0 } });
  }
  await db.companyMembership.create({ data: { companyId: firstCompanyId, userId: accounts.EMPLOYEE_SELF_SERVICE.id, role: 'EMPLOYEE_SELF_SERVICE' } });
  await db.payrollRuleSet.create({ data: { name: 'Synthetic browser options fixture', version: marker, effectiveFrom: new Date(`${year}-01-01`), effectiveTo: new Date(`${year}-12-31`), province: 'BC', cppRate: .0595, cppExemption: 3500, cppMaximumPensionable: 70000, cppMaximumEmployee: 3956.75, cpp2Rate: .04, cpp2MaximumPensionable: 80000, cpp2MaximumEmployee: 400, eiRate: .0164, eiMaximumInsurable: 67000, eiMaximumEmployee: 1100, federalBasicAmount: 16000, provincialBasicAmount: 12000, federalTaxBrackets: [{ limit: 50000, rate: .14 }, { limit: null, rate: .20 }], provincialTaxBrackets: [{ limit: null, rate: .05 }], source: 'TEST ONLY' } });
});

test.afterAll(async () => {
  try {
    if (organizationId) {
      await db.remittance.deleteMany({ where: { company: { organizationId } } });
      await db.organization.deleteMany({ where: { id: organizationId } });
    }
    await db.payrollRuleSet.deleteMany({ where: { version: marker } });
  } finally { await db.$disconnect(); }
});

async function enter(page: Page, role: string) {
  const { id, email, firstName, lastName, role: userRole, tokenVersion } = accounts[role];
  const account = { id, email, firstName, lastName, role: userRole, tokenVersion };
  const token = new JwtService({ secret: 'browser-test-secret-not-for-production-12345678' }).sign({ sub: account.id, ver: account.tokenVersion }, { expiresIn: '1h' });
  await page.goto('/');
  await page.evaluate(({ token, account, companyId }) => {
    localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('accessToken', token);
    localStorage.setItem('payrollUser', JSON.stringify(account));
    sessionStorage.setItem('engrave.activeCompanyId', companyId);
  }, { token, account, companyId: firstCompanyId });
  await page.goto(role === 'PLATFORM_ADMIN' ? '/admin/workspaces' : role === 'EMPLOYEE_SELF_SERVICE' ? '/employee/payslips' : '/dashboard');
  return token;
}

test('account menus, search, guide, navigation and logout work for all four account types', async ({ page }) => {
  test.setTimeout(90000); page.setDefaultTimeout(15000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  for (const role of ['PLATFORM_ADMIN', 'OWNER', 'PAYROLL_CLERK', 'EMPLOYEE_SELF_SERVICE']) {
    await enter(page, role);
    const home = new URL(page.url()).pathname;
    await page.getByRole('button', { name: 'Open workspace guide', exact: true }).click();
    await expect(page.getByRole('dialog', { name: /Your next great payday/ })).toBeVisible();
    await page.getByRole('button', { name: 'Close guide', exact: true }).click();
    await page.getByRole('button', { name: 'Search workspace', exact: true }).click();
    await page.getByRole('textbox', { name: 'Search pages and actions' }).fill('profile');
    await page.getByRole('dialog').getByRole('link', { name: /My profile/ }).click();
    await expect(page.getByRole('button', { name: 'Save profile', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Account menu', exact: true }).click();
    await page.getByRole('link', { name: 'Change password', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Change password', exact: true })).toBeVisible();
    await page.goto(home);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
    const nav = page.getByRole('dialog', { name: 'Navigation', exact: true });
    await expect(nav).toBeVisible();
    await nav.getByRole('link', { name: 'Engrave On Payrole home', exact: true }).click();
    await expect(nav).not.toBeVisible();
    await page.getByRole('button', { name: 'Account menu', exact: true }).click();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(() => localStorage.getItem('accessToken'))).toBeNull();
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  expect(errors).toEqual([]);
});

test('each company role has working pages and appropriately restricted actions', async ({ page }) => {
  test.setTimeout(120000); page.setDefaultTimeout(15000);
  const errors: string[] = [], failures: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().includes('/api/') && response.status() >= 400) failures.push(`${response.status()} ${new URL(response.url()).pathname}`); });
  for (const role of roles) {
    await enter(page, role);
    await expect(page.getByRole('combobox', { name: 'Active company', exact: true })).toHaveValue(firstCompanyId);
    await expect(page.locator('#employees').getByText('Audit Employee', { exact: true })).toBeVisible();
    const write = ['OWNER', 'PAYROLL_CLERK', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER', 'HR_MANAGER'].includes(role);
    const add = page.getByRole('button', { name: 'Add employee', exact: true });
    if (write) await expect(add).toBeEnabled(); else await expect(add).toBeDisabled();
    await page.getByRole('tab', { name: 'Daily shifts', exact: true }).click();
    const shift = page.getByRole('button', { name: 'Add shift', exact: true });
    if (write) await expect(shift).toBeEnabled(); else await expect(shift).toBeDisabled();
    if (role === 'HR_MANAGER') {
      await expect(page.locator('#pay-runs')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'T4 slips', exact: true })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Remittances', exact: true })).toHaveCount(0);
    } else {
      await page.getByRole('link', { name: 'T4 slips', exact: true }).click();
      await expect(page.getByRole('combobox', { name: 'Company', exact: true })).toHaveValue(firstCompanyId);
      const generate = page.getByRole('button', { name: 'Generate T4 drafts', exact: true });
      if (['OWNER', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER'].includes(role)) await expect(generate).toBeEnabled(); else await expect(generate).toBeDisabled();
    }
    await page.goto('/dashboard/roe');
    await expect(page.getByRole('combobox', { name: 'Company', exact: true })).toHaveValue(firstCompanyId);
    await page.getByRole('combobox', { name: 'Employee', exact: true }).selectOption(employeeId);
    await page.getByLabel('First day of interruption of earnings', { exact: true }).fill(interruption);
    const create = page.getByRole('button', { name: 'Create ROE draft', exact: true });
    if (write) await expect(create).toBeEnabled(); else await expect(create).toBeDisabled();
    if (role !== 'OWNER') {
      await page.goto(`/settings/companies/${firstCompanyId}/remittance-frequency`);
      await expect(page.getByRole('button', { name: 'Save remittance frequency', exact: true })).toBeDisabled();
    }
  }
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test('hours CRUD, payroll processing, history, company settings and report previews work end to end', async ({ page, request }) => {
  test.setTimeout(180000); page.setDefaultTimeout(15000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enter(page, 'OWNER');
  const totals = page.locator('#pay-period-hours');
  await totals.getByRole('button', { name: 'Edit', exact: true }).click();
  await totals.getByLabel('Regular hours', { exact: true }).fill('82');
  await totals.getByRole('button', { name: 'Update total hours', exact: true }).click();
  await expect(totals.getByRole('cell', { name: '82.00', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.dismiss());
  await totals.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(totals.getByRole('cell', { name: '82.00', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await totals.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(totals.getByText('No pay-period totals found for the selected period.', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Daily shifts', exact: true }).click();
  await page.locator('#pay-runs').getByRole('button', { name: 'Enter hours', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Period totals', exact: true })).toHaveAttribute('aria-selected', 'true');
  await totals.getByRole('button', { name: 'Enter total hours', exact: true }).click();
  await totals.getByRole('combobox', { name: 'Employee', exact: true }).selectOption(employeeId);
  await totals.getByLabel('Regular hours', { exact: true }).fill('80');
  await totals.getByRole('button', { name: 'Save total hours', exact: true }).click();
  await expect(totals.getByRole('cell', { name: '80.00', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Daily shifts', exact: true }).click();
  const shifts = page.locator('#daily-shifts-panel');
  await shifts.getByRole('button', { name: 'Add shift', exact: true }).click();
  await shifts.getByRole('combobox', { name: 'Employee', exact: true }).selectOption(employeeId);
  await shifts.getByLabel('Work date', { exact: true }).fill(start);
  await shifts.getByLabel('Start time', { exact: true }).fill('09:00');
  await shifts.getByLabel('End time', { exact: true }).fill('17:30');
  await shifts.getByLabel('Unpaid break minutes', { exact: true }).fill('30');
  await shifts.getByRole('button', { name: 'Save shift', exact: true }).click();
  await expect(shifts.getByRole('cell', { name: '8.00', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.dismiss());
  await shifts.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(shifts.getByRole('cell', { name: 'APPROVED', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept('Browser rejection check'));
  await shifts.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(shifts.getByRole('cell', { name: 'REJECTED', exact: true })).toBeVisible();
  await shifts.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(shifts.getByRole('cell', { name: 'APPROVED', exact: true })).toBeVisible();
  await shifts.getByRole('button', { name: 'Add shift', exact: true }).click();
  await shifts.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(shifts.getByLabel('Work date', { exact: true })).toHaveValue(start);
  await shifts.getByLabel('End time', { exact: true }).fill('18:30');
  await shifts.getByRole('button', { name: 'Update shift', exact: true }).click();
  await expect(shifts.getByRole('cell', { name: '1.00', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await shifts.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(shifts.getByText('Time entry deleted successfully.', { exact: true })).toBeVisible();
  await page.locator('#pay-runs').getByRole('button', { name: 'Select all eligible', exact: true }).click();
  const created = page.waitForResponse(response => response.url().endsWith('/api/pay-runs') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Create pay run from selected period', exact: true }).click();
  const run = await (await created).json(); expect(run.id).toBeTruthy();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText('Pay run calculated successfully.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View details', exact: true }).click();
  await expect(page.getByTestId('pay-run-details')).toContainText('$2,000.00');
  const clerkToken = await enter(page, 'PAYROLL_CLERK');
  await expect(page.getByRole('button', { name: 'Finalize payroll', exact: true })).toHaveCount(0);
  expect((await request.post(`/api/pay-runs/${run.id}/finalize`, { headers: { Authorization: `Bearer ${clerkToken}` } })).status()).toBe(403);
  await enter(page, 'OWNER');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Finalize payroll', exact: true }).click();
  await expect(page.getByText('Pay run finalized successfully.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Record test payment', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Mark test payment paid', exact: true }).click();
  await expect(page.getByText('Test payment recorded and pay run marked PAID in the database.', { exact: true })).toBeVisible();
  expect((await db.payRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('PAID');
  await page.getByRole('link', { name: 'Payroll history', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'PAID', exact: true })).toBeVisible();
  await page.getByPlaceholder('Search pay run, employee, number, or pay date').fill('Audit Employee');
  await expect(page.getByRole('cell', { name: 'PAID', exact: true })).toBeVisible();
  await page.goto('/dashboard/pay-stubs');
  await page.getByRole('button', { name: /View payslip for Audit Employee/ }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
  expect((await downloading).suggestedFilename()).toMatch(/\.pdf$/);
  await page.getByRole('button', { name: 'Close payslip', exact: true }).click();
  await page.goto('/dashboard/t4');
  await page.getByLabel('Tax year', { exact: true }).fill(String(year));
  await page.getByRole('button', { name: 'Generate T4 drafts', exact: true }).click();
  await expect(page.getByText('One T4 draft was generated or updated and saved to the database.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Preview XML', exact: true }).click();
  await expect(page.locator('pre')).toContainText('<T4Slip>');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.goto('/dashboard/remittances');
  await page.getByRole('button', { name: 'Advanced custom period', exact: true }).click();
  await page.getByLabel('Period start', { exact: true }).fill(start);
  await page.getByLabel('Period end', { exact: true }).fill(payDate);
  await page.getByRole('button', { name: 'Review custom remittance', exact: true }).click();
  await expect(page.getByText('Preview summary', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create draft remittance', exact: true }).click();
  await expect(page.getByText('Your remittance draft is saved. No CRA payment or submission was made.', { exact: true })).toBeVisible();
  const remittance = await db.remittance.findFirstOrThrow({ where: { companyId: firstCompanyId } });
  expect(remittance.status).toBe('DRAFT');
  await db.employee.update({ where: { id: employeeId }, data: { isActive: false, terminationDate: new Date(interruption), terminationReason: 'E00: Resignation' } });
  await page.goto('/dashboard/employees');
  await page.getByRole('combobox', { name: 'Employee status filter', exact: true }).selectOption('INACTIVE');
  await page.getByRole('button', { name: 'Create ROE', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Employee', exact: true })).toHaveValue(employeeId);
  await expect(page.getByLabel('First day of interruption of earnings', { exact: true })).toHaveValue(interruption);
  await expect(page.getByRole('combobox', { name: 'Reason for leaving', exact: true })).toHaveValue('E00');
  await page.getByRole('button', { name: 'Create ROE draft', exact: true }).click();
  await expect(page.getByText('ROE draft was created and saved to the database.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Preview XML', exact: true }).click();
  await expect(page.locator('pre')).toContainText('<ROEHEADER');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  // The older selected company must remain selected throughout navigation.
  await page.goto(`/settings/companies/${firstCompanyId}/remittance-frequency`);
  await expect(page.getByRole('combobox', { name: 'Company', exact: true }).locator('option')).toHaveCount(3);
  await page.getByRole('radio', { name: /Quarterly/ }).check();
  await page.getByRole('button', { name: 'Save remittance frequency', exact: true }).click();
  await expect(page.getByText('Remittance frequency updated successfully.', { exact: true })).toBeVisible();
  expect((await db.company.findUniqueOrThrow({ where: { id: firstCompanyId } })).remittanceFrequency).toBe('QUARTERLY');
  await page.getByRole('combobox', { name: 'Company', exact: true }).selectOption(secondCompanyId);
  await expect(page).toHaveURL(`/settings/companies/${secondCompanyId}/remittance-frequency`);
  await expect(page.getByRole('heading', { name: 'Remittance frequency', exact: true })).toBeVisible();
  await page.goto('/dashboard/employees');
  await expect(page.getByRole('combobox', { name: 'Company', exact: true })).toHaveValue(secondCompanyId);
  await expect(page.getByRole('cell', { name: 'Other Employee', exact: true })).toBeVisible();
  await page.goto('/dashboard/payroll-history');
  await expect(page.getByRole('combobox', { name: 'Company', exact: true })).toHaveValue(secondCompanyId);
  await expect(page.getByRole('cell', { name: 'PAID', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
