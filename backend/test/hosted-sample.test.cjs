const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { readSeedConfig, seedPlan } = require('../prisma/seed-sample-workspace.cjs');
const { samplePayrollVisible } = require('../dist/sample-payroll');

const environment = {
  DATABASE_URL: 'postgresql://sample:private-fixture-password@demo.invalid/sample_database?sslmode=require',
  SAMPLE_DATABASE_HOST: 'demo.invalid', SAMPLE_DATABASE_NAME: 'sample_database', SAMPLE_SEED_KEY: 'unit-fixture',
  SAMPLE_ADMIN_EMAIL: 'owner@example.test', SAMPLE_CUSTOMER_EMAIL: 'customer@example.test',
  SAMPLE_ADMIN_PASSWORD: 'PrivateAdminFixture!2026', SAMPLE_CUSTOMER_PASSWORD: 'PrivateCustomerFixture!2026',
};

test('hosted sample seed requires the exact database target and distinct private accounts', () => {
  for (const extra of [
    { SAMPLE_DATABASE_HOST: '' }, { SAMPLE_DATABASE_HOST: 'other.invalid' },
    { SAMPLE_DATABASE_NAME: 'another_database' }, { DATABASE_URL: 'https://demo.invalid/sample_database' },
    { SAMPLE_ADMIN_EMAIL: 'not-an-email' }, { SAMPLE_CUSTOMER_EMAIL: environment.SAMPLE_ADMIN_EMAIL },
    { SAMPLE_ADMIN_PASSWORD: 'short' }, { SAMPLE_CUSTOMER_PASSWORD: 'REPLACE_WITH_A_PRIVATE_PASSWORD' },
    { SAMPLE_SEED_KEY: '../another-workspace' },
  ]) assert.throws(() => readSeedConfig({ ...environment, ...extra }));
  const config = readSeedConfig({ ...environment, SAMPLE_ADMIN_EMAIL: ' OWNER@EXAMPLE.TEST ' });
  assert.equal(config.adminEmail, 'owner@example.test');
  assert.equal(seedPlan(config).payrollHistory.totalPayslips, 12);
});

test('previewing the hosted sample seed makes no database connection and does not print credentials', () => {
  // demo.invalid cannot be a reachable database; preview must still complete.
  const output = execFileSync(process.execPath, [path.join(__dirname, '../prisma/seed-sample-workspace.cjs')], {
    env: { ...process.env, ...environment }, encoding: 'utf8', timeout: 10000,
  });
  assert.match(output, /Preview only/);
  assert.match(output, /No database connection or writes were made/);
  for (const secret of [environment.DATABASE_URL, 'private-fixture-password', environment.SAMPLE_ADMIN_PASSWORD, environment.SAMPLE_CUSTOMER_PASSWORD]) assert(!output.includes(secret));
});

test('production sample visibility is limited to explicitly enabled workspace IDs', () => {
  assert.equal(samplePayrollVisible('real', { NODE_ENV: 'production' }), false);
  assert.equal(samplePayrollVisible('real', { NODE_ENV: 'production', SAMPLE_WORKSPACE_IDS: 'sample, other' }), false);
  assert.equal(samplePayrollVisible('sample', { NODE_ENV: 'production', SAMPLE_WORKSPACE_IDS: ' sample , other ' }), true);
  assert.equal(samplePayrollVisible('sam', { NODE_ENV: 'production', SAMPLE_WORKSPACE_IDS: 'sample' }), false);
  assert.equal(samplePayrollVisible('sample', { NODE_ENV: 'test' }), true);
});
