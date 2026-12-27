const { PrismaClient, Prisma } = require('@prisma/client');
const bcrypt = require('bcrypt');

const ORGANIZATION_SLUG = 'engrave-on-platform-administration';
const ORGANIZATION_NAME = 'Engrave On Platform Administration';

function readAdminConfig(env = process.env) {
  let url;
  try { url = new URL(env.DATABASE_URL || ''); } catch { throw new Error('DATABASE_URL must contain the direct PostgreSQL connection URL'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.password) throw new Error('Use a password-authenticated PostgreSQL connection URL');
  const email = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('ADMIN_EMAIL must be a valid private login email');
  const password = env.ADMIN_PASSWORD || '';
  if (password && (password.length < 16 || /REPLACE_WITH|PASTE_|CHOOSE_|YOUR_PRIVATE/i.test(password))) throw new Error('ADMIN_PASSWORD must contain a private password of at least 16 characters');
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  if (!databaseName) throw new Error('DATABASE_URL must specify the target database name');
  return { databaseUrl: env.DATABASE_URL, databaseHost: url.hostname, databaseName, email, password };
}

function adminPlan(config) {
  return { databaseHost: config.databaseHost, databaseName: config.databaseName, email: config.email, role: 'PLATFORM_ADMIN',
    action: 'Create an administrator if the email is unused; preserve an existing active platform admin and its password',
    initialPasswordConfigured: !!config.password, newAccountMustChangePassword: true };
}

async function provisionAdmin(prisma, config) {
  config = readAdminConfig({ DATABASE_URL: config.databaseUrl, ADMIN_EMAIL: config.email, ADMIN_PASSWORD: config.password });
  const passwordHash = config.password ? await bcrypt.hash(config.password, 12) : null;
  return prisma.$transaction(async tx => {
    const existing = await tx.user.findUnique({ where: { email: config.email }, include: { organization: true } });
    if (existing) {
      if (existing.role !== 'PLATFORM_ADMIN' || !existing.isActive || !existing.organization.isActive) throw new Error('ADMIN_EMAIL belongs to an inactive account or a non-platform-admin account; existing data was preserved');
      return { id: existing.id, email: existing.email, role: existing.role, organizationId: existing.organizationId, created: false };
    }
    if (!passwordHash) throw new Error('ADMIN_PASSWORD is required to create a new administrator');
    let organization = await tx.organization.findUnique({ where: { slug: ORGANIZATION_SLUG }, include: { users: { select: { role: true } }, _count: { select: { companies: true } } } });
    if (organization) {
      if (!organization.isActive || organization.name !== ORGANIZATION_NAME || organization._count.companies || organization.users.some(user => user.role !== 'PLATFORM_ADMIN')) throw new Error('The platform organization slug belongs to another workspace; existing data was preserved');
    } else {
      organization = await tx.organization.create({ data: { name: ORGANIZATION_NAME, slug: ORGANIZATION_SLUG } });
    }
    const admin = await tx.user.create({ data: { email: config.email, passwordHash, firstName: 'Platform', lastName: 'Administrator', organizationId: organization.id, role: 'PLATFORM_ADMIN', mustChangePassword: true } });
    await tx.auditEvent.create({ data: { organizationId: organization.id, actorUserId: admin.id, action: 'PLATFORM_ADMIN_PROVISIONED', entityType: 'User', entityId: admin.id, afterData: { role: 'PLATFORM_ADMIN' } } });
    return { id: admin.id, email: admin.email, role: admin.role, organizationId: organization.id, created: true };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply') || args.length > 1) throw new Error('Run without arguments to preview, or pass --apply to provision the administrator');
  const config = readAdminConfig();
  console.log(JSON.stringify(adminPlan(config), null, 2));
  if (!args.includes('--apply')) {
    console.log('Preview only. No database connection or writes were made. Pass --apply to create the administrator.');
    return;
  }
  const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  try {
    const result = await provisionAdmin(prisma, config);
    console.log(result.created ? `Platform administrator created: ${result.email}. Change the temporary password at first login.` : `Existing platform administrator preserved: ${result.email}. Its current password is unchanged.`);
  } finally { await prisma.$disconnect(); }
}

if (require.main === module) main().catch(error => { console.error(error.code || error.errorCode || error.message); process.exitCode = 1; });
module.exports = { readAdminConfig, adminPlan, provisionAdmin };
