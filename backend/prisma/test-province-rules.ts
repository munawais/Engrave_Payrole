import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const provinces = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'SK', 'YT'];
  const missing: string[] = [];

  for (const province of provinces) {
    const rules = await prisma.payrollRuleSet.findFirst({
      where: {
        province,
        isActive: true,
        effectiveFrom: { lte: new Date('2026-08-20T00:00:00.000Z') },
        OR: [
          { effectiveTo: null },
          { effectiveTo: { gte: new Date('2026-08-20T00:00:00.000Z') } },
        ],
      },
    });

    if (!rules) missing.push(province);
  }

  if (missing.length) {
    throw new Error(`Missing active rules for: ${missing.join(', ')}`);
  }

  console.log('Province rules lookup passed for all 12 seeded provinces and territories.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
