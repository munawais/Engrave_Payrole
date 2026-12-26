import { BadRequestException, Injectable } from '@nestjs/common';
import { PayrollRuleSet, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

@Injectable()
export class PayrollRulesService {
  constructor(private readonly prisma: PrismaService) {}

  async getRulesForProvince(province: string, payPeriodStart: Date, db: Prisma.TransactionClient = this.prisma): Promise<PayrollRuleSet> {
    const normalized = province.trim().toUpperCase();
    const supported = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'SK', 'YT'];

    if (!supported.includes(normalized)) {
      throw new BadRequestException(`Unsupported province or territory: ${province}`);
    }

    const rules = await db.payrollRuleSet.findFirst({
      where: {
        province: normalized,
        isActive: true,
        effectiveFrom: { lte: payPeriodStart },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: payPeriodStart } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });

    if (!rules || rules.effectiveFrom.getUTCFullYear() !== payPeriodStart.getUTCFullYear()) {
      throw new BadRequestException(
        `No active payroll rules found for ${normalized} covering ${payPeriodStart.toISOString().slice(0, 10)}.`,
      );
    }

    return rules;
  }
}
