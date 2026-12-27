const { spawnSync } = require('node:child_process');
const { PrismaClient } = require('@prisma/client');
const { readAdminConfig, provisionAdmin } = require('./provision-admin.cjs');

function deploymentPlan(env = process.env) {
  if (env.VERCEL_ENV !== 'production') return { skipped: true };
  let applicationUrl, migrationUrl;
  try {
    applicationUrl = new URL(env.DATABASE_URL || '');
    migrationUrl = new URL(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || '');
  } catch { throw new Error('Production deployment requires DATABASE_URL and a direct PostgreSQL migration connection'); }
  if (!['postgres:', 'postgresql:'].includes(applicationUrl.protocol) || !applicationUrl.hostname || !applicationUrl.password) throw new Error('DATABASE_URL must be a password-authenticated PostgreSQL connection URL');
  if (migrationUrl.hostname.endsWith('.neon.tech') && migrationUrl.hostname.includes('-pooler.')) throw new Error('Set DATABASE_URL_UNPOOLED to the direct Neon connection for deployment migrations');
  const schema = url => url.searchParams.get('schema') || 'public';
  if (applicationUrl.pathname !== migrationUrl.pathname || schema(applicationUrl) !== schema(migrationUrl)) throw new Error('DATABASE_URL and DATABASE_URL_UNPOOLED must target the same database and schema');
  if (applicationUrl.hostname.endsWith('.neon.tech') && migrationUrl.hostname.endsWith('.neon.tech') && applicationUrl.hostname.replace('-pooler.', '.') !== migrationUrl.hostname) throw new Error('DATABASE_URL_UNPOOLED must target the same Neon branch as DATABASE_URL');
  const admin = readAdminConfig({ ...env, DATABASE_URL: migrationUrl.toString() });
  return { skipped: false, admin };
}

function migrateDatabase(databaseUrl, env) {
  const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: require('node:path').resolve(__dirname, '..'), env: { ...env, DATABASE_URL: databaseUrl }, stdio: 'inherit',
  });
  if (result.error || result.status !== 0) throw new Error('Database migrations failed. Administrator provisioning was not run.');
}

async function setupDeployment(env = process.env, dependencies = {}) {
  const plan = deploymentPlan(env);
  if (plan.skipped) return { skipped: true };
  await (dependencies.migrate || migrateDatabase)(plan.admin.databaseUrl, env);
  const client = dependencies.createClient
    ? dependencies.createClient(plan.admin.databaseUrl)
    : new PrismaClient({ datasources: { db: { url: plan.admin.databaseUrl } } });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await (dependencies.provision || provisionAdmin)(client, plan.admin);
        return { skipped: false, adminCreated: result.created };
      } catch (error) {
        // Another deployment can finish provisioning the same account first.
        if (attempt === 2 || !['P2002', 'P2034'].includes(error.code)) throw error;
      }
    }
  } finally { await client.$disconnect(); }
}

if (require.main === module) {
  setupDeployment().then(result => {
    if (result.skipped) console.log('Skipping production database setup outside the Production deployment environment.');
    else console.log(result.adminCreated ? 'Production migrations applied and initial platform administrator created. Change the temporary password at first login.' : 'Production migrations applied. Existing platform administrator and password preserved.');
  }).catch(error => { console.error(error.code || error.errorCode || error.message); process.exitCode = 1; });
}

module.exports = { deploymentPlan, setupDeployment };
