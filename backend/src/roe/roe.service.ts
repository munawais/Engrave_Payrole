import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ROEReason } from '@prisma/client';
import { PrismaService } from '../prisma.service';

const REASON_CODE_MAP: Record<string, ROEReason> = {
  A00: ROEReason.SHORTAGE_OF_WORK,
  A01: ROEReason.END_OF_CONTRACT,
  B00: ROEReason.STRIKE_LOCKOUT,
  D00: ROEReason.SICKNESS,
  E00: ROEReason.RESIGNATION,
  E05: ROEReason.VOLUNTARY_RETIREMENT,
  F00: ROEReason.MATERNITY_LEAVE,
  G00: ROEReason.MANDATORY_RETIREMENT,
  G07: ROEReason.RETIREMENT_WORKFORCE_REDUCTION,
  H00: ROEReason.OTHER,
  J00: ROEReason.OTHER,
  K00: ROEReason.OTHER,
  M00: ROEReason.TERMINATION,
  P00: ROEReason.PARENTAL_LEAVE,
  Z00: ROEReason.COMPASSIONATE_CARE,
};

const REASON_XML_CODE: Record<string, string> = {
  VOLUNTARY_RETIREMENT: 'E05',
  MANDATORY_RETIREMENT: 'G00',
  RETIREMENT_WORKFORCE_REDUCTION: 'G07',
  SHORTAGE_OF_WORK: 'A00',
  END_OF_CONTRACT: 'A01',
  RESIGNATION: 'E00',
  TERMINATION: 'M00',
  STRIKE_LOCKOUT: 'B00',
  SICKNESS: 'D00',
  MATERNITY_LEAVE: 'F00',
  PARENTAL_LEAVE: 'P00',
  COMPASSIONATE_CARE: 'Z00',
  OTHER: 'K00',
};

@Injectable()
export class ROEService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeReasonCode(value: string): string {
    const code = String(value || '').split(':')[0].trim().toUpperCase();

    if (!REASON_CODE_MAP[code]) {
      throw new BadRequestException(
        `Unsupported ROE reason code: ${value}`,
      );
    }

    return code;
  }

  private mapReason(value: string): ROEReason {
    return REASON_CODE_MAP[this.normalizeReasonCode(value)];
  }

  async createROE(
    employeeId: string,
    reasonForLeaving: string,
    interruptionDate: string,
    organizationId: string,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: { company: true },
    });

    if (!employee || employee.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this employee');
    }

    const interruptionDateObj = new Date(`${interruptionDate}T00:00:00.000Z`);

    if (Number.isNaN(interruptionDateObj.getTime())) {
      throw new BadRequestException('Invalid interruption date');
    }

    const existingDraft = await this.prisma.rOE.findFirst({
      where: {
        employeeId,
        interruptionDate: interruptionDateObj,
        status: 'DRAFT',
      },
      include: {
        employee: true,
        company: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (existingDraft) {
      return existingDraft;
    }

    const startDate = new Date(interruptionDateObj);
    startDate.setUTCDate(startDate.getUTCDate() - 364);

    const payRunLines = await this.prisma.payRunLine.findMany({
      where: {
        employeeId,
        payRun: {
          status: {
            in: ['FINALIZED', 'PAID'],
          },
          payPeriodStart: {
            gte: startDate,
          },
          payPeriodEnd: {
            lte: interruptionDateObj,
          },
        },
      },
      include: {
        payRun: true,
      },
      orderBy: {
        payRun: {
          payPeriodStart: 'asc',
        },
      },
    });

    const payPeriods = payRunLines.map((line) => ({
      startDate: line.payRun.payPeriodStart,
      endDate: line.payRun.payPeriodEnd,
      insurableHours:
        Number(line.regularHours) + Number(line.overtimeHours),
      insurableEarnings: Number(line.grossPay),
    }));

    const insurableEarnings = payPeriods.reduce(
      (total, period) => total + period.insurableEarnings,
      0,
    );

    const insurableHours = payPeriods.reduce(
      (total, period) => total + period.insurableHours,
      0,
    );

    const firstPayPeriod = payRunLines[0]?.payRun;
    const lastPayPeriod = payRunLines[payRunLines.length - 1]?.payRun;

    return this.prisma.rOE.create({
      data: {
        referenceNumber: `ROE-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 11)}`,
        employeeId,
        companyId: employee.companyId,
        issueDate: new Date(),
        reasonForLeaving: this.mapReason(reasonForLeaving),
        interruptionDate: interruptionDateObj,
        insurableEarnings,
        insurableHours,
        payPeriods,
        firstPayPeriodStart: firstPayPeriod?.payPeriodStart,
        firstPayPeriodEnd: firstPayPeriod?.payPeriodEnd,
        lastPayPeriodStart: lastPayPeriod?.payPeriodStart,
        lastPayPeriodEnd: lastPayPeriod?.payPeriodEnd,
        status: 'DRAFT',
      },
      include: {
        employee: true,
        company: true,
      },
    });
  }

  async getROE(roeId: string, organizationId: string) {
    const roe = await this.prisma.rOE.findUnique({
      where: { id: roeId },
      include: {
        employee: true,
        company: true,
      },
    });

    if (!roe) {
      throw new NotFoundException('ROE not found');
    }

    if (roe.company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this ROE');
    }

    return roe;
  }

  async getROEsByCompany(companyId: string, organizationId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company || company.organizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this company');
    }

    return this.prisma.rOE.findMany({
      where: { companyId },
      include: {
        employee: true,
      },
      orderBy: {
        issueDate: 'desc',
      },
    });
  }

  validateServiceCanadaXml(xml: string) {
    if (!xml || !xml.trim().startsWith('<?xml version=')) {
      throw new BadRequestException(
        'Generated ROE XML must begin with the XML declaration.',
      );
    }

    if (xml.length > 1048576) {
      throw new BadRequestException(
        'ROE payroll extract XML exceeds the 1 MB limit.',
      );
    }

    return {
      valid: true,
      bytes: Buffer.byteLength(xml, 'utf8'),
    };
  }

  generateServiceCanadaXml(roe: any) {
    const escape = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const date = (value: unknown) => {
      if (!value) return '';

      const parsed = new Date(String(value));

      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid ROE date.');
      }

      return `${parsed.getUTCFullYear()}-${String(
        parsed.getUTCMonth() + 1,
      ).padStart(2, '0')}-${String(parsed.getUTCDate()).padStart(2, '0')}`;
    };

    const money = (value: unknown) => Number(value || 0).toFixed(2);

    const reasonCode =
      REASON_XML_CODE[String(roe.reasonForLeaving)] ||
      String(roe.reasonForLeaving);

    const periods = Array.isArray(roe.payPeriods) ? roe.payPeriods : [];

    const periodXml = periods
      .slice(0, 53)
      .map(
        (period: any, index: number) =>
          `<PP nbr="${index + 1}"><AMT>${money(
            period.insurableEarnings,
          )}</AMT></PP>`,
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8"?>
<ROEHEADER FileVersion="W-2.0" SoftwareVendor="Payroll SaaS" ProductName="Payroll SaaS" ProductVersion="1.0">
<ROE PrintingLanguage="E" Issue="D">
<B3>${escape(roe.referenceNumber)}</B3>
<B5>${escape(roe.company.craPayrollAccount)}</B5>
<B6>${escape(String(roe.employee.payFrequency || 'W'))}</B6>
<B8>${escape(roe.employee.sin)}</B8>
<B9><FN>${escape(roe.employee.firstName)}</FN><LN>${escape(roe.employee.lastName)}</LN></B9>
<B10>${date(roe.employee.hireDate)}</B10>
<B11>${date(roe.lastDayWorked || roe.interruptionDate)}</B11>
<B12>${date(roe.lastPayPeriodEnd || roe.interruptionDate)}</B12>
<B15A>${Math.ceil(Number(roe.insurableHours || 0))}</B15A>
<B15C>${periodXml}</B15C>
<B16><CD>${escape(reasonCode)}</CD></B16>
${Number(roe.vacationPay || 0) > 0 ? `<B17A><VP nbr="1"><AMT>${money(roe.vacationPay)}</AMT></VP></B17A>` : ''}
<B20>E</B20>
</ROE>
</ROEHEADER>`;
  }
}
