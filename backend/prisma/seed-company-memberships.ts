import { PrismaClient, CompanyRole, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const admins = await prisma.user.findMany({
    where: {
      role: Role.ADMIN,
      isActive: true,
    },
    select: {
      id: true,
      organizationId: true,
      email: true,
    },
  });

  let createdOrUpdated = 0;

  for (const admin of admins) {
    const companies = await prisma.company.findMany({
      where: {
        organizationId: admin.organizationId,
      },
      select: {
        id: true,
        name: true,
      },
    });

    for (const company of companies) {
      await prisma.companyMembership.upsert({
        where: {
          userId_companyId: {
            userId: admin.id,
            companyId: company.id,
          },
        },
        update: {
          role: CompanyRole.OWNER,
          isActive: true,
        },
        create: {
          userId: admin.id,
          companyId: company.id,
          role: CompanyRole.OWNER,
          isActive: true,
          assignedByUserId: admin.id,
        },
      });

      await prisma.auditEvent.create({
        data: {
          organizationId: admin.organizationId,
          companyId: company.id,
          actorUserId: admin.id,
          action: 'COMPANY_MEMBERSHIP_SEEDED',
          entityType: 'CompanyMembership',
          entityId: `${admin.id}:${company.id}`,
          afterData: {
            role: CompanyRole.OWNER,
            source: 'phase-1-seed',
            userEmail: admin.email,
          },
        },
      });

      createdOrUpdated += 1;
    }
  }

  console.log(`Seeded or verified ${createdOrUpdated} owner membership record(s).`);

  const memberships = await prisma.companyMembership.findMany({
    include: {
      user: {
        select: {
          email: true,
          firstName: true,
          lastName: true,
        },
      },
      company: {
        select: {
          name: true,
        },
      },
    },
    orderBy: [
      { company: { name: 'asc' } },
      { user: { email: 'asc' } },
    ],
  });

  console.table(
    memberships.map((membership) => ({
      company: membership.company.name,
      user: membership.user.email,
      role: membership.role,
      active: membership.isActive,
      assignedAt: membership.assignedAt.toISOString(),
    })),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
