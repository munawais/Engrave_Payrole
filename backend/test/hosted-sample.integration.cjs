const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { seedSampleWorkspace, readSeedConfig } = require('../prisma/seed-sample-workspace.cjs');
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test')) throw new Error('Use a disposable payroll_test database');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = 'sample-integration-secret-not-for-production-123456';
process.env.NODE_ENV = 'production';
process.env.SAMPLE_WORKSPACE_IDS = '';
process.env.PAYROLL_COMPLIANCE_VERIFIED = 'false';
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/setup');
const { PrismaService } = require('../dist/prisma.service');
const marker = randomUUID();
const fixturePassword = 'PrivateExistingFixture!2026';
const customerPassword = 'PrivateSampleCustomer!2026';
const changedPassword = 'ChangedSampleCustomer!2026';
const cleanupIds = new Set();
let app, db, base, platform, platformOrg, realOrg, realOwner, realCompany, realRun, realToken, config, seeded, customerToken;
const plain = value => JSON.parse(JSON.stringify(value));

async function request(route, method = 'GET', body, token = customerToken, status = 200) {
  const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => null);
  assert.equal(response.status, status, `${method} ${route}: ${JSON.stringify(data)}`);
  return data;
}

before(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app); await app.listen(0, '127.0.0.1'); base = (await app.getUrl()) + '/api'; db = app.get(PrismaService);
  platformOrg = await db.organization.create({ data: { name: 'Existing platform fixture', slug: `sample-platform-${marker}` } }); cleanupIds.add(platformOrg.id);
  platform = await db.user.create({ data: { email: `sample-platform-${marker}@example.test`, passwordHash: await bcrypt.hash(fixturePassword, 12), firstName: 'Existing', lastName: 'Administrator', role: 'PLATFORM_ADMIN', organizationId: platformOrg.id } });
  realOrg = await db.organization.create({ data: { name: 'Existing customer fixture', slug: `sample-real-${marker}` } }); cleanupIds.add(realOrg.id);
  realOwner = await db.user.create({ data: { email: `sample-real-${marker}@example.test`, passwordHash: await bcrypt.hash(fixturePassword, 12), firstName: 'Existing', lastName: 'Customer', role: 'ADMIN', organizationId: realOrg.id } });
  realToken = (await request('/auth/login', 'POST', { email: realOwner.email, password: fixturePassword }, null)).accessToken;
  realCompany = await request('/companies', 'POST', { name: 'Existing payroll fixture', province: 'BC' }, realToken, 201);
  const employee = await db.employee.create({ data: { companyId: realCompany.id, employeeNumber: 'EXISTING-001', sin: '900000001', firstName: 'Existing', lastName: 'Employee', province: 'BC', hireDate: new Date('2024-01-01'), payType: 'HOURLY', payFrequency: 'BI_WEEKLY', hourlyRate: 25 } });
  realRun = await db.payRun.create({ data: { companyId: realCompany.id, createdBy: realOwner.id, name: 'Existing paid fixture', status: 'PAID', frequency: 'BI_WEEKLY', payPeriodStart: new Date('2026-11-01'), payPeriodEnd: new Date('2026-11-14'), payDate: new Date('2026-11-15'), totalGross: 2000, totalDeductions: 400, totalNet: 1600, lines: { create: { employeeId: employee.id, grossPay: 2000, totalDeductions: 400, netPay: 1600 } } }, include: { lines: true } });
  const url = new URL(process.env.TEST_DATABASE_URL);
  config = readSeedConfig({ DATABASE_URL: url.toString(), SAMPLE_DATABASE_HOST: url.hostname, SAMPLE_DATABASE_NAME: decodeURIComponent(url.pathname.slice(1)), SAMPLE_SEED_KEY: `integration-${marker.slice(0, 8)}`, SAMPLE_ADMIN_EMAIL: platform.email, SAMPLE_CUSTOMER_EMAIL: `sample-customer-${marker}@example.test`, SAMPLE_CUSTOMER_PASSWORD: customerPassword });
});

after(async () => {
  if (db) await db.organization.deleteMany({ where: { id: { in: [...cleanupIds] } } });
  if (app) await app.close();
});

test('hosted sample workspace is additive, private and repeatable in a production environment', async t => {
  await t.test('reuses the platform admin and creates four employees with three SAMPLE payslips each', async () => {
    const adminBefore = plain(await db.user.findUnique({ where: { id: platform.id } }));
    const realBefore = plain(await db.payRun.findUnique({ where: { id: realRun.id }, include: { lines: true } }));
    seeded = await seedSampleWorkspace(db, config); cleanupIds.add(seeded.workspaceId);
    assert.equal(seeded.admin.id, platform.id); assert.equal(seeded.admin.created, false);
    assert.deepEqual(plain(await db.user.findUnique({ where: { id: platform.id } })), adminBefore);
    assert.deepEqual(plain(await db.payRun.findUnique({ where: { id: realRun.id }, include: { lines: true } })), realBefore);
    assert.equal(await db.employee.count({ where: { companyId: seeded.companyId } }), 4);
    assert.equal(await db.user.count({ where: { organizationId: seeded.workspaceId } }), 1);
    assert.equal(await db.payRun.count({ where: { companyId: seeded.companyId, status: 'SAMPLE' } }), 3);
    assert.equal(await db.payRun.count({ where: { companyId: seeded.companyId, status: { in: ['FINALIZED', 'PAID'] } } }), 0);
    for (const employeeId of seeded.employeeIds) assert.equal(await db.payRunLine.count({ where: { employeeId, payRun: { status: 'SAMPLE' } } }), 3);
    const counts = async () => Promise.all([db.organization.count(), db.user.count(), db.company.count(), db.employee.count(), db.payRun.count(), db.payRunLine.count(), db.auditEvent.count()]);
    const before = await counts(); await seedSampleWorkspace(db, config); assert.deepEqual(await counts(), before);
  });

  await t.test('forces a first-login password change and preserves the changed password on reruns', async () => {
    const first = await request('/auth/login', 'POST', { email: config.customerEmail, password: customerPassword }, null);
    assert.equal(first.user.role, 'ADMIN'); assert.equal(first.user.mustChangePassword, true);
    await request('/pay-stubs', 'GET', undefined, first.accessToken, 403);
    customerToken = (await request('/auth/change-password', 'POST', { currentPassword: customerPassword, newPassword: changedPassword }, first.accessToken, 201)).accessToken;
    const customerBefore = plain(await db.user.findUnique({ where: { id: seeded.customer.id } }));
    await seedSampleWorkspace(db, config);
    assert.deepEqual(plain(await db.user.findUnique({ where: { id: seeded.customer.id } })), customerBefore);
    await request('/auth/login', 'POST', { email: config.customerEmail, password: changedPassword }, null);
  });

  await t.test('shows sample history only after the exact workspace is enabled and keeps default payroll lists unchanged', async () => {
    assert.equal((await request('/pay-stubs')).total, 0);
    assert.equal((await request(`/pay-runs?companyId=${seeded.companyId}&includeSamples=true`)).length, 0);
    process.env.SAMPLE_WORKSPACE_IDS = seeded.workspaceId;
    const slips = await request('/pay-stubs'); assert.equal(slips.total, 12); assert(slips.items.every(slip => slip.isSample && slip.payRun.status === 'SAMPLE'));
    assert.equal((await request('/pay-stubs?search=Ava%20Chen')).total, 3);
    const history = await request(`/pay-runs?companyId=${seeded.companyId}&includeSamples=true`); assert.equal(history.length, 3); assert(history.every(run => run.status === 'SAMPLE' && run.employeeCount === 4));
    for (const run of history) {
      const sum = key => run.lines.reduce((total, line) => total + Math.round(Number(line[key]) * 100), 0);
      assert.equal(Math.round(Number(run.totalGross) * 100), sum('grossPay'));
      assert.equal(Math.round(Number(run.totalDeductions) * 100), sum('totalDeductions'));
      assert.equal(Math.round(Number(run.totalNet) * 100), sum('netPay'));
    }
    assert.equal((await request(`/pay-runs?companyId=${seeded.companyId}`)).length, 0);
    await request(`/pay-runs?companyId=${seeded.companyId}&includeSamples=yes`, 'GET', undefined, customerToken, 400);
    assert.equal((await request(`/pay-runs?companyId=${realCompany.id}&includeSamples=true`, 'GET', undefined, realToken)).length, 1);
  });

  await t.test('enforces tenant and payslip permissions for sample records', async () => {
    await request(`/pay-runs?companyId=${realCompany.id}&includeSamples=true`, 'GET', undefined, customerToken, 403);
    await request(`/pay-runs?companyId=${seeded.companyId}&includeSamples=true`, 'GET', undefined, realToken, 403);
    await request(`/pay-stubs/${seeded.sampleLineIds[0]}`, 'GET', undefined, realToken, 403);
    const employee = await db.employee.findFirst({ where: { companyId: realCompany.id } });
    const hidden = await db.payRun.create({ data: { companyId: realCompany.id, createdBy: realOwner.id, name: 'Unenabled sample fixture', status: 'SAMPLE', frequency: 'BI_WEEKLY', payPeriodStart: new Date('2026-10-01'), payPeriodEnd: new Date('2026-10-14'), payDate: new Date('2026-10-15'), lines: { create: { employeeId: employee.id } } }, include: { lines: true } });
    assert.equal((await request(`/pay-runs?companyId=${realCompany.id}&includeSamples=true`, 'GET', undefined, realToken)).length, 1);
    assert.equal((await request('/pay-stubs', 'GET', undefined, realToken)).total, 1);
    await request(`/pay-stubs/${hidden.lines[0].id}`, 'GET', undefined, realToken, 404);
    const clerk = await db.user.create({ data: { email: `sample-clerk-${marker}@example.test`, firstName: 'Sample', lastName: 'Clerk', passwordHash: await bcrypt.hash(fixturePassword, 12), role: 'EMPLOYEE', organizationId: seeded.workspaceId, companyMemberships: { create: { companyId: seeded.companyId, role: 'PAYROLL_CLERK' } } } });
    const clerkToken = (await request('/auth/login', 'POST', { email: clerk.email, password: fixturePassword }, null)).accessToken;
    const restricted = await request(`/pay-runs?companyId=${seeded.companyId}&includeSamples=true`, 'GET', undefined, clerkToken);
    assert(restricted.every(run => run.lines.length === 0 && run.payslipsRestricted));
    await request('/pay-stubs', 'GET', undefined, clerkToken, 403);
  });

  await t.test('sample PDFs stay labeled and sample payroll stays out of publication, tax and financial totals', async () => {
    const pdf = await fetch(base + `/pay-stubs/${seeded.sampleLineIds[0]}/pdf`, { headers: { Authorization: `Bearer ${customerToken}` } });
    assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-disposition'), /sample-payslip-/);
    const bytes = Buffer.from(await pdf.arrayBuffer()); assert.equal(bytes.subarray(0, 4).toString(), '%PDF'); assert.match(bytes.toString(), /SAMPLE Payslip/);
    for (const action of ['calculate', 'finalize', 'mark-paid']) await request(`/pay-runs/${seeded.sampleRunIds[0]}/${action}`, 'POST', action === 'mark-paid' ? { paymentMethod: 'EFT' } : {}, customerToken, 400);
    assert.equal((await request(`/t4/generate/${seeded.companyId}/2026`, 'POST', {}, customerToken, 201)).length, 0);
    assert.equal(await db.payRun.count({ where: { companyId: seeded.companyId, status: { in: ['FINALIZED', 'PAID'] } } }), 0);
    const original = await db.payRun.findUnique({ where: { id: realRun.id }, include: { lines: true } }); assert.deepEqual(plain(original), plain(realRun));
  });

  await t.test('rolls back collisions without changing real customer credentials or promoting their role', async () => {
    const before = await db.organization.count(); const realBefore = plain(await db.user.findUnique({ where: { id: realOwner.id } }));
    await assert.rejects(seedSampleWorkspace(db, { ...config, seedKey: `${config.seedKey}-collision`, customerEmail: realOwner.email }), /already belongs to another record/);
    assert.equal(await db.organization.count(), before);
    await assert.rejects(seedSampleWorkspace(db, { ...config, seedKey: `${config.seedKey}-role`, adminEmail: realOwner.email }), /non-platform-admin/);
    assert.deepEqual(plain(await db.user.findUnique({ where: { id: realOwner.id } })), realBefore);
  });

  await t.test('new platform admins require a private password and must change it at first login', async () => {
    const extra = { ...config, seedKey: `${config.seedKey}-new`, adminEmail: `sample-new-admin-${marker}@example.test`, customerEmail: `sample-new-customer-${marker}@example.test` };
    const before = await db.organization.count();
    await assert.rejects(seedSampleWorkspace(db, extra), /SAMPLE_ADMIN_PASSWORD is required/); assert.equal(await db.organization.count(), before);
    const result = await seedSampleWorkspace(db, { ...extra, adminPassword: 'PrivateNewAdminFixture!2026' }); cleanupIds.add(result.workspaceId); cleanupIds.add(result.platformId);
    assert.equal(result.admin.created, true);
    const first = await request('/auth/login', 'POST', { email: extra.adminEmail, password: 'PrivateNewAdminFixture!2026' }, null);
    assert.equal(first.user.role, 'PLATFORM_ADMIN'); assert.equal(first.user.mustChangePassword, true);
    await request('/admin/workspaces', 'GET', undefined, first.accessToken, 403);
  });
});
