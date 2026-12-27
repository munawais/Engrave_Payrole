const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { provisionAdmin, readAdminConfig } = require('../prisma/provision-admin.cjs');
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.startsWith('/payroll_test')) throw new Error('Use a disposable payroll_test database');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = 'admin-provisioning-test-secret-not-for-production-123456';
process.env.NODE_ENV = 'production';
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/setup');
const { PrismaService } = require('../dist/prisma.service');
const marker = randomUUID();
const password = 'PrivateActualAdminFixture!2026';
const cleanupIds = new Set();
let app, db, base, config, admin, customer;
const plain = value => JSON.parse(JSON.stringify(value));

async function request(route, method = 'GET', body, token, status = 200) {
  const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => null); assert.equal(response.status, status, JSON.stringify(data)); return data;
}

before(async () => {
  app = await NestFactory.create(AppModule, { logger: false }); configureApp(app); await app.listen(0, '127.0.0.1'); base = (await app.getUrl()) + '/api'; db = app.get(PrismaService);
  config = readAdminConfig({ DATABASE_URL: process.env.TEST_DATABASE_URL, ADMIN_EMAIL: `actual-admin-${marker}@example.test`, ADMIN_PASSWORD: password });
  const organization = await db.organization.create({ data: { name: 'Existing customer fixture', slug: `admin-existing-${marker}` } }); cleanupIds.add(organization.id);
  customer = await db.user.create({ data: { email: `admin-customer-${marker}@example.test`, firstName: 'Existing', lastName: 'Customer', passwordHash: await bcrypt.hash(password, 12), role: 'ADMIN', organizationId: organization.id } });
});
after(async () => { if (db) await db.organization.deleteMany({ where: { id: { in: [...cleanupIds] } } }); if (app) await app.close(); });

test('actual platform-admin provisioning creates only the intended account and preserves existing identities', async t => {
  await t.test('missing passwords abort before creating a new administrator', async () => {
    const before = await db.organization.count(); await assert.rejects(provisionAdmin(db, { ...config, password: '' }), /ADMIN_PASSWORD is required/); assert.equal(await db.organization.count(), before);
  });
  await t.test('creates an audited platform admin with a hashed temporary password and no sample data', async () => {
    const counts = await Promise.all([db.employee.count(), db.payRun.count(), db.company.count()]);
    admin = await provisionAdmin(db, config); cleanupIds.add(admin.organizationId); assert.equal(admin.created, true);
    const record = await db.user.findUnique({ where: { id: admin.id } }); assert.equal(record.role, 'PLATFORM_ADMIN'); assert.equal(record.mustChangePassword, true); assert(await bcrypt.compare(password, record.passwordHash)); assert.notEqual(record.passwordHash, password);
    assert.equal(await db.auditEvent.count({ where: { entityId: admin.id, action: 'PLATFORM_ADMIN_PROVISIONED' } }), 1);
    assert.deepEqual(await Promise.all([db.employee.count(), db.payRun.count(), db.company.count()]), counts);
  });
  await t.test('requires the first-login password change before platform administration', async () => {
    const first = await request('/auth/login', 'POST', { email: config.email, password }); assert.equal(first.user.role, 'PLATFORM_ADMIN'); assert.equal(first.user.mustChangePassword, true);
    await request('/admin/workspaces', 'GET', undefined, first.accessToken, 403);
    const changed = await request('/auth/change-password', 'POST', { currentPassword: password, newPassword: 'ChangedActualAdminFixture!2026' }, first.accessToken, 201);
    await request('/admin/workspaces', 'GET', undefined, changed.accessToken);
  });
  await t.test('repeated provisioning preserves the existing password, role, timestamps and audit history', async () => {
    const before = plain(await db.user.findUnique({ where: { id: admin.id } })); const count = await db.auditEvent.count();
    const result = await provisionAdmin(db, { ...config, password: 'AnotherPrivateFixture!2026' }); assert.equal(result.created, false);
    await provisionAdmin(db, { ...config, password: '' }); assert.deepEqual(plain(await db.user.findUnique({ where: { id: admin.id } })), before); assert.equal(await db.auditEvent.count(), count);
  });
  await t.test('does not promote a customer or reactivate disabled accounts', async () => {
    const before = plain(await db.user.findUnique({ where: { id: customer.id } })); await assert.rejects(provisionAdmin(db, { ...config, email: customer.email }), /non-platform-admin/); assert.deepEqual(plain(await db.user.findUnique({ where: { id: customer.id } })), before);
    await db.user.update({ where: { id: admin.id }, data: { isActive: false } });
    const disabled = plain(await db.user.findUnique({ where: { id: admin.id } })); await assert.rejects(provisionAdmin(db, config), /inactive account/); assert.deepEqual(plain(await db.user.findUnique({ where: { id: admin.id } })), disabled);
    await db.user.update({ where: { id: admin.id }, data: { isActive: true } });
  });
  await t.test('refuses a conflicting customer workspace under the reserved platform slug', async () => {
    await db.organization.update({ where: { id: admin.organizationId }, data: { slug: `admin-retired-${marker}` } });
    const conflict = await db.organization.create({ data: { name: 'Engrave On Platform Administration', slug: 'engrave-on-platform-administration', companies: { create: { name: 'Existing customer company', province: 'BC' } } } }); cleanupIds.add(conflict.id);
    const counts = await Promise.all([db.organization.count(), db.user.count()]);
    await assert.rejects(provisionAdmin(db, { ...config, email: `another-admin-${marker}@example.test` }), /slug belongs to another workspace/);
    assert.deepEqual(await Promise.all([db.organization.count(), db.user.count()]), counts);
  });
});
