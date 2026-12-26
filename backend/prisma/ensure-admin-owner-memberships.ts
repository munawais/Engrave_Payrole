import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = 'admin@payrolltest.local';

  const adminUser = await prisma.user.findFirst({
    where: { email: adminEmail },
  });

  if (!adminUser) {
    console.error('Admin user not found:', adminEmail);
    await prisma.$disconnect();
    return;
  }

  console.log('Admin user found:', adminUser.id, adminUser.email);

  const companies = await prisma.company.findMany({
    where: { organizationId: adminUser.organizationId },
  });

  console.log('Companies in organization:', companies.length);

  for (const company of companies) {
    const existing = await prisma.companyMembership.findFirst({
      where: {
        userId: adminUser.id,
        companyId: company.id,
      },
    });

    if (!existing) {
      const created = await prisma.companyMembership.create({
        data: {
          userId: adminUser.id,
          companyId: company.id,
          role: 'OWNER',
          isOwner: true,
          canManageRoles: true,
          isActive: true,
          assignedByUserId: adminUser.id,
        },
      });
      console.log('Created OWNER membership for company:', company.id, company.name);
    } else if (!existing.isActive || existing.role !== 'OWNER' || !existing.isOwner || !existing.canManageRoles) {
      const updated = await prisma.companyMembership.update({
        where: { id: existing.id },
        data: {
          role: 'OWNER',
          isOwner: true,
          canManageRoles: true,
          isActive: true,
          assignedByUserId: adminUser.id,
        },
      });
      console.log('Updated membership to OWNER for company:', company.id, company.name);
    } else {
      console.log('Membership already correct for company:', company.id, company.name);
    }
  }

  await prisma.$disconnect();
  console.log('Done.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
