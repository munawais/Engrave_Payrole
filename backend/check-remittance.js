const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

(async () => {
  const total = await prisma.organization.count();
  const perPayRun = await prisma.organization.count({ where: { remittanceFrequency: 'PER_PAY_RUN' } });
  const yearly = await prisma.organization.count({ where: { remittanceFrequency: 'YEARLY' } });
  const quarterly = await prisma.organization.count({ where: { remittanceFrequency: 'QUARTERLY' } });
  const monthly = await prisma.organization.count({ where: { remittanceFrequency: 'MONTHLY' } });
  const acc1 = await prisma.organization.count({ where: { remittanceFrequency: 'ACCELERATED_THRESHOLD_1' } });
  const acc2 = await prisma.organization.count({ where: { remittanceFrequency: 'ACCELERATED_THRESHOLD_2' } });

  console.log('Total organizations:', total);
  console.log('PER_PAY_RUN:', perPayRun);
  console.log('YEARLY:', yearly);
  console.log('QUARTERLY:', quarterly);
  console.log('MONTHLY:', monthly);
  console.log('ACCELERATED_THRESHOLD_1:', acc1);
  console.log('ACCELERATED_THRESHOLD_2:', acc2);

  await prisma.$disconnect();
})();
