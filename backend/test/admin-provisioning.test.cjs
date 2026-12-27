const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { readAdminConfig } = require('../prisma/provision-admin.cjs');
const { readSeedConfig } = require('../prisma/seed-sample-workspace.cjs');
const environment = { DATABASE_URL: 'postgresql://owner:private-fixture-database-password@demo.invalid/payroll', ADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'PrivateAdminFixture!2026' };

test('actual admin configuration validates the target, identity and temporary password', () => {
  for (const extra of [{ DATABASE_URL: 'bad' }, { DATABASE_URL: 'https://demo.invalid/payroll' }, { DATABASE_URL: 'postgresql://owner:secret@demo.invalid/' }, { ADMIN_EMAIL: '' }, { ADMIN_EMAIL: 'bad' }, { ADMIN_PASSWORD: 'short' }, { ADMIN_PASSWORD: 'YOUR_PRIVATE_PASSWORD_GOES_HERE' }]) assert.throws(() => readAdminConfig({ ...environment, ...extra }));
  assert.equal(readAdminConfig({ ...environment, ADMIN_EMAIL: ' OWNER@EXAMPLE.TEST ' }).email, 'owner@example.test');
});

test('admin preview does not connect to a database or print credentials', () => {
  const output = execFileSync(process.execPath, [path.join(__dirname, '../prisma/provision-admin.cjs')], { env: { ...process.env, ...environment }, encoding: 'utf8', timeout: 10000 });
  assert.match(output, /Preview only/); assert.match(output, /PLATFORM_ADMIN/);
  for (const secret of [environment.ADMIN_PASSWORD, environment.DATABASE_URL, 'private-fixture-database-password']) assert(!output.includes(secret));
});

test('sample seed accepts the actual admin environment variables', () => {
  const config = readSeedConfig({ ...environment, SAMPLE_DATABASE_HOST: 'demo.invalid', SAMPLE_DATABASE_NAME: 'payroll', SAMPLE_CUSTOMER_EMAIL: 'customer@example.test', SAMPLE_CUSTOMER_PASSWORD: 'PrivateCustomerFixture!2026' });
  assert.equal(config.adminEmail, environment.ADMIN_EMAIL); assert.equal(config.adminPassword, environment.ADMIN_PASSWORD);
});
