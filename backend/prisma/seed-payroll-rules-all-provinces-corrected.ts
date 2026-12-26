import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Bracket = { limit: number | null; rate: number };

const federalTaxBrackets: Bracket[] = [
  { limit: 58523, rate: 0.14 },
  { limit: 117045, rate: 0.205 },
  { limit: 181440, rate: 0.26 },
  { limit: 258482, rate: 0.29 },
  { limit: null, rate: 0.33 },
];

const provincialRules: Record<string, { name: string; basic: number; brackets: Bracket[] }> = {
  AB: {
    name: 'Alberta',
    basic: 22000,
    brackets: [
      { limit: 61200, rate: 0.10 },
      { limit: 122400, rate: 0.12 },
      { limit: 163300, rate: 0.13 },
      { limit: 246000, rate: 0.14 },
      { limit: null, rate: 0.15 },
    ],
  },
  BC: {
    name: 'British Columbia',
    basic: 12982,
    brackets: [
      { limit: 50363, rate: 0.056 },
      { limit: 100728, rate: 0.077 },
      { limit: 115648, rate: 0.105 },
      { limit: 140430, rate: 0.1229 },
      { limit: 190405, rate: 0.147 },
      { limit: 265545, rate: 0.168 },
      { limit: null, rate: 0.20 },
    ],
  },
  MB: {
    name: 'Manitoba',
    basic: 15780,
    brackets: [
      { limit: 47564, rate: 0.108 },
      { limit: 101200, rate: 0.1275 },
      { limit: null, rate: 0.174 },
    ],
  },
  NB: {
    name: 'New Brunswick',
    basic: 13244,
    brackets: [
      { limit: 52142, rate: 0.094 },
      { limit: 104284, rate: 0.14 },
      { limit: 169086, rate: 0.16 },
      { limit: 193760, rate: 0.195 },
      { limit: null, rate: 0.203 },
    ],
  },
  NL: {
    name: 'Newfoundland and Labrador',
    basic: 11180,
    brackets: [
      { limit: 44704, rate: 0.087 },
      { limit: 89409, rate: 0.145 },
      { limit: 145239, rate: 0.158 },
      { limit: 202996, rate: 0.178 },
      { limit: 254829, rate: 0.198 },
      { limit: 509658, rate: 0.208 },
      { limit: 1019316, rate: 0.213 },
      { limit: null, rate: 0.218 },
    ],
  },
  NS: {
    name: 'Nova Scotia',
    basic: 8481,
    brackets: [
      { limit: 29590, rate: 0.0879 },
      { limit: 59180, rate: 0.1495 },
      { limit: 95883, rate: 0.1667 },
      { limit: 154650, rate: 0.175 },
      { limit: null, rate: 0.21 },
    ],
  },
  NT: {
    name: 'Northwest Territories',
    basic: 19154,
    brackets: [
      { limit: 51964, rate: 0.059 },
      { limit: 103930, rate: 0.086 },
      { limit: 168967, rate: 0.122 },
      { limit: null, rate: 0.1405 },
    ],
  },
  NU: {
    name: 'Nunavut',
    basic: 19274,
    brackets: [
      { limit: 54707, rate: 0.04 },
      { limit: 109413, rate: 0.07 },
      { limit: 177881, rate: 0.09 },
      { limit: null, rate: 0.115 },
    ],
  },
  ON: {
    name: 'Ontario',
    basic: 12525,
    brackets: [
      { limit: 53891, rate: 0.0505 },
      { limit: 107785, rate: 0.0915 },
      { limit: 150000, rate: 0.1116 },
      { limit: 220000, rate: 0.1216 },
      { limit: null, rate: 0.1316 },
    ],
  },
  PE: {
    name: 'Prince Edward Island',
    basic: 14650,
    brackets: [
      { limit: 32656, rate: 0.095 },
      { limit: 64313, rate: 0.1347 },
      { limit: 105000, rate: 0.166 },
      { limit: 140000, rate: 0.18 },
      { limit: null, rate: 0.1875 },
    ],
  },
  SK: {
    name: 'Saskatchewan',
    basic: 18391,
    brackets: [
      { limit: 52057, rate: 0.105 },
      { limit: 148734, rate: 0.125 },
      { limit: null, rate: 0.145 },
    ],
  },
  YT: {
    name: 'Yukon',
    basic: 16452,
    brackets: [
      { limit: 58523, rate: 0.064 },
      { limit: 117045, rate: 0.09 },
      { limit: 181440, rate: 0.109 },
      { limit: 500000, rate: 0.128 },
      { limit: null, rate: 0.15 },
    ],
  },
};

async function main() {
  for (const [province, rules] of Object.entries(provincialRules)) {
    await prisma.payrollRuleSet.upsert({
      where: {
        version_province: { version: '2026-01', province },
      },
      update: {
        name: `Canada payroll rules 2026 - ${rules.name}`,
        isActive: true,
        effectiveTo: null,
        provincialBasicAmount: rules.basic,
        provincialTaxBrackets: rules.brackets,
      },
      create: {
        name: `Canada payroll rules 2026 - ${rules.name}`,
        version: '2026-01',
        effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
        province,
        cppRate: 0.0595,
        cppExemption: 3500,
        cppMaximumPensionable: 74600,
        cppMaximumEmployee: 4230.45,
        cpp2Rate: 0.04,
        cpp2MaximumPensionable: 85000,
        cpp2MaximumEmployee: 416,
        eiRate: 0.0163,
        eiMaximumInsurable: 68900,
        eiMaximumEmployee: 1123.07,
        federalBasicAmount: 16452,
        provincialBasicAmount: rules.basic,
        federalTaxBrackets,
        provincialTaxBrackets: rules.brackets,
        source: '2026 payroll rules; verify against official CRA formulas before production use',
        isActive: true,
      },
    });
  }

  console.log('Seeded 12 provincial and territorial rule sets.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
