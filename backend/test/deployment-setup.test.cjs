const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { deploymentPlan, setupDeployment } = require('../prisma/setup-deployment.cjs');
const environment = {
  VERCEL_ENV: 'production',
  DATABASE_URL: 'postgresql://app:private-runtime-fixture@ep-test-pooler.region.aws.neon.tech/payroll?sslmode=require',
  DATABASE_URL_UNPOOLED: 'postgresql://owner:private-migration-fixture@ep-test.region.aws.neon.tech/payroll?sslmode=require',
  ADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'PrivateDeploymentFixture!2026',
};

test('preview and local builds skip all database and admin setup', async () => {
  for (const VERCEL_ENV of ['preview', 'development', undefined]) {
    const result = await setupDeployment({ VERCEL_ENV }, { migrate() { throw new Error('Migration must not run'); }, createClient() { throw new Error('Database must not open'); } });
    assert.deepEqual(result, { skipped: true });
  }
  const output = execFileSync(process.execPath, [path.join(__dirname, '../prisma/setup-deployment.cjs')], { env: { ...process.env, VERCEL_ENV: 'preview' }, encoding: 'utf8', timeout: 10000 });
  assert.match(output, /Skipping production database setup/);
});

test('production setup validates the migration target and credentials before any writes', () => {
  const plan = deploymentPlan(environment);
  assert.equal(plan.admin.databaseUrl, environment.DATABASE_URL_UNPOOLED);
  for (const extra of [
    { ADMIN_EMAIL: '' }, { ADMIN_PASSWORD: 'short' }, { DATABASE_URL: 'https://example.test/payroll' },
    { DATABASE_URL_UNPOOLED: '' },
    { DATABASE_URL_UNPOOLED: environment.DATABASE_URL_UNPOOLED.replace('/payroll?', '/another_database?') },
    { DATABASE_URL_UNPOOLED: environment.DATABASE_URL_UNPOOLED.replace('ep-test.', 'ep-another-branch.') },
    { DATABASE_URL_UNPOOLED: environment.DATABASE_URL_UNPOOLED + '&schema=another_schema' },
  ]) assert.throws(() => deploymentPlan({ ...environment, ...extra }));
  assert.equal(deploymentPlan({ ...environment, ADMIN_PASSWORD: '' }).admin.password, '');
});

test('migration failure prevents admin provisioning', async () => {
  await assert.rejects(setupDeployment(environment, {
    migrate() { throw new Error('Migration fixture failure'); },
    createClient() { throw new Error('Admin connection must not open'); },
  }), /Migration fixture failure/);
});

test('successful production setup migrates first and disconnects after provisioning', async () => {
  const actions = [];
  const result = await setupDeployment(environment, {
    migrate(url) { assert.equal(url, environment.DATABASE_URL_UNPOOLED); actions.push('migrate'); },
    createClient(url) { assert.equal(url, environment.DATABASE_URL_UNPOOLED); actions.push('connect'); return { async $disconnect() { actions.push('disconnect'); } }; },
    async provision(client, config) { assert.equal(config.email, environment.ADMIN_EMAIL); actions.push('provision'); return { created: true }; },
  });
  assert.deepEqual(actions, ['migrate', 'connect', 'provision', 'disconnect']);
  assert.deepEqual(result, { skipped: false, adminCreated: true });
});

test('a concurrent admin creation can be retried without resetting credentials', async () => {
  let attempts = 0, disconnected = false;
  const result = await setupDeployment(environment, {
    migrate() {}, createClient() { return { async $disconnect() { disconnected = true; } }; },
    async provision() { if (++attempts === 1) throw Object.assign(new Error('Concurrent fixture'), { code: 'P2002' }); return { created: false }; },
  });
  assert.equal(attempts, 2); assert.equal(disconnected, true); assert.equal(result.adminCreated, false);
});

test('account conflicts stop deployment and close the admin connection', async () => {
  let disconnected = false;
  await assert.rejects(setupDeployment(environment, {
    migrate() {}, createClient() { return { async $disconnect() { disconnected = true; } }; },
    async provision() { throw new Error('Existing customer email conflict'); },
  }), /Existing customer email conflict/);
  assert.equal(disconnected, true);
});
