const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

(async () => {
  // Create or find an organization
  let org = await prisma.organization.findFirst();
  if (!org) {
    console.log('No organization found. Creating one...');
    org = await prisma.organization.create({
      data: {
        name: 'Test Org',
        slug: 'test-org',
        plan: 'STARTER',
      },
    });
    console.log('Created organization:', org.id);
  } else {
    console.log('Using existing organization:', org.id);
  }

  // Create or find a company
  let company = await prisma.company.findFirst();
  if (!company) {
    company = await prisma.company.create({
      data: {
        name: 'Test Company',
        legalName: 'Test Company Ltd.',
        craNumber: '123456789RC0001',
        payrollAccountNumber: 'AB1234567',
        addressLine1: '100 Main St',
        city: 'St. John\'s',
        province: 'NL',
        postalCode: 'A1A 1A1',
        remittanceFrequency: 'MONTHLY',
        organizationId: org.id,
      },
    });
    console.log('Created company:', company.id);
  } else {
    console.log('Using existing company:', company.id);
  }

  const employee = await prisma.employee.create({
    data: {
      employeeNumber: 'TEST001',
      sin: '123456789',
      firstName: 'Test',
      lastName: 'User',
      dateOfBirth: new Date('1990-05-15'),
      addressLine1: '123 Main St',
      addressLine2: 'Apt 4B',
      city: 'St. John\'s',
      province: 'NL',
      postalCode: 'A1A 1A1',
      hireDate: new Date(),
      payType: 'HOURLY',
      payFrequency: 'WEEKLY',
      hourlyRate: 20,
      vacationPercent: 4,
      td1Federal: 0,
      td1Provincial: 0,
      companyId: company.id,
    },
  });

  console.log('Created employee with new fields:');
  console.log({
    id: employee.id,
    firstName: employee.firstName,
    dateOfBirth: employee.dateOfBirth,
    addressLine1: employee.addressLine1,
    addressLine2: employee.addressLine2,
    city: employee.city,
    postalCode: employee.postalCode,
  });

  await prisma.$disconnect();
})();
