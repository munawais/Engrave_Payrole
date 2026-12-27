import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PayRunStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { PayslipQueryDto } from './payslip-query.dto';
import PDFDocument from 'pdfkit';
import { samplePayrollVisible } from '../sample-payroll';

type Actor = { id: string; organizationId: string; role: string };
const amountKeys = ['regularHours','overtimeHours','grossPay','cppEmployee','cpp2Employee','eiEmployee','cppEmployer','cpp2Employer','eiEmployer','totalEmployerContributions','federalTax','provincialTax','totalDeductions','netPay'] as const;
const include = { employee: { select: { id: true, userId: true, firstName: true, lastName: true, employeeNumber: true, province: true, payType: true } }, payRun: { include: { company: true } } } as const;
type Line = Prisma.PayRunLineGetPayload<{ include: typeof include }>;

@Injectable()
export class PayStubService {
  constructor(private readonly prisma: PrismaService) {}

  private readableStatuses(organizationId: string): PayRunStatus[] {
    return samplePayrollVisible(organizationId) ? ['FINALIZED', 'PAID', 'SAMPLE'] : ['FINALIZED', 'PAID'];
  }

  private async scope(actor: Actor) {
    const user = await this.prisma.user.findUnique({ where: { id: actor.id }, include: { employeeProfile: true, organization: true } });
    if (!user?.isActive || !user.organization.isActive || user.organizationId !== actor.organizationId || user.mustChangePassword) throw new ForbiddenException('Payslip access is unavailable');
    const memberships = await this.prisma.companyMembership.findMany({
      where: { userId: actor.id, isActive: true, company: { organizationId: actor.organizationId, isActive: true } },
      include: { company: { select: { id: true, name: true } } },
    });
    const selfService = user.role === 'EMPLOYEE_SELF_SERVICE';
    const employee = selfService ? user.employeeProfile : null;
    const allowed = memberships.filter(m => selfService
      ? employee?.companyId === m.companyId && m.role === 'EMPLOYEE_SELF_SERVICE'
      : m.role !== 'EMPLOYEE_SELF_SERVICE' && (user.role === 'ADMIN' || m.isOwner || m.role === 'OWNER' || m.canViewPayslips));
    return { selfService, employee, companies: allowed.map(m => m.company), companyIds: allowed.map(m => m.companyId) };
  }

  async access(actor: Actor) {
    const scope = await this.scope(actor);
    return { mode: scope.selfService ? 'employee' : 'workspace', allowed: !!scope.companyIds.length, companies: scope.companies,
      employee: scope.employee ? { name: `${scope.employee.firstName} ${scope.employee.lastName}`, employeeNumber: scope.employee.employeeNumber } : null };
  }

  async list(actor: Actor, query: PayslipQueryDto) {
    const scope = await this.scope(actor);
    if (!scope.companyIds.length || query.companyId && !scope.companyIds.includes(query.companyId)) throw new ForbiddenException('Ask your workspace admin for payslip access');
    const base: Prisma.PayRunLineWhereInput = {
      ...(scope.selfService ? { employeeId: scope.employee.id } : {}),
      payRun: { ...(query.payRunId ? { id: query.payRunId } : {}), companyId: query.companyId || { in: scope.companyIds }, status: { in: this.readableStatuses(actor.organizationId) } },
    };
    const where: Prisma.PayRunLineWhereInput = { AND: [base,
      ...(query.year ? [{ payRun: { payDate: { gte: new Date(Date.UTC(query.year, 0, 1)), lt: new Date(Date.UTC(query.year + 1, 0, 1)) } } }] : []),
      ...(query.search?.trim() ? query.search.trim().split(/\s+/).map(term => ({ OR: [
        { employee: { firstName: { contains: term, mode: 'insensitive' as const } } },
        { employee: { lastName: { contains: term, mode: 'insensitive' as const } } },
        { employee: { employeeNumber: { contains: term, mode: 'insensitive' as const } } },
        { payRun: { name: { contains: term, mode: 'insensitive' as const } } },
      ] })) : []),
    ] };
    const [lines, total, dates] = await this.prisma.$transaction([
      this.prisma.payRunLine.findMany({ where, include, orderBy: [{ payRun: { payDate: 'desc' } }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      this.prisma.payRunLine.count({ where }),
      this.prisma.payRun.findMany({ where: { companyId: query.companyId || { in: scope.companyIds }, status: { in: this.readableStatuses(actor.organizationId) }, ...(scope.selfService ? { lines: { some: { employeeId: scope.employee.id } } } : {}) }, select: { payDate: true }, distinct: ['payDate'] }),
    ]);
    return { items: lines.map(line => this.present(line)), total, page: query.page, pageSize: query.pageSize, years: [...new Set(dates.map(d => d.payDate.getUTCFullYear()))].sort((a,b) => b-a) };
  }

  private async authorizedLine(id: string, actor: Actor) {
    const scope = await this.scope(actor);
    const line = await this.prisma.payRunLine.findUnique({ where: { id }, include });
    if (!line) throw new NotFoundException('Payslip not found');
    if (line.payRun.company.organizationId !== actor.organizationId || !scope.companyIds.includes(line.payRun.companyId) || scope.selfService && line.employeeId !== scope.employee?.id) throw new ForbiddenException('You do not have access to this payslip');
    if (!this.readableStatuses(actor.organizationId).includes(line.payRun.status)) throw new NotFoundException('Payslip is available after payroll is finalized');
    return line;
  }

  private present(line: Line) {
    const snapshot = (line.payslipSnapshot || {}) as Record<string, string | null>;
    // Older records did not capture a rate. Never substitute the current pay rate.
    return {
      id: line.id, isSample: line.payRun.status === 'SAMPLE', employee: { name: snapshot.employeeName || `${line.employee.firstName} ${line.employee.lastName}`, employeeNumber: snapshot.employeeNumber || line.employee.employeeNumber, province: snapshot.province || line.employee.province, payType: snapshot.payType || line.employee.payType, hourlyRate: snapshot.hourlyRate ?? null },
      company: { id: line.payRun.companyId, name: snapshot.companyName || line.payRun.company.legalName || line.payRun.company.name, address: snapshot.companyAddress ?? '' },
      payRun: { id: line.payRunId, name: line.payRun.name, status: line.payRun.status, payPeriodStart: line.payRun.payPeriodStart, payPeriodEnd: line.payRun.payPeriodEnd, payDate: line.payRun.payDate, frequency: line.payRun.frequency },
      ...(Object.fromEntries(amountKeys.map(k => [k, Number(line[k])])) as Record<typeof amountKeys[number], number>),
    };
  }

  async details(id: string, actor: Actor) { return this.present(await this.authorizedLine(id, actor)); }

  async generatePayStub(id: string, actor: Actor) {
    const slip = await this.details(id, actor);
    const doc = new PDFDocument({ size: 'LETTER', margin: 48, info: { Title: slip.isSample ? 'SAMPLE Payslip - Download testing only' : 'Engrave Payrole - Payslip', Author: 'Engrave Payrole' } });
    doc.rect(0,0,doc.page.width,doc.page.height).fill('white');
    const chunks: Buffer[] = [];
    const completed = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    });
    const indigo = '#5142B7'; const ink = '#22213D'; const muted = '#69657E';
    const date = (value: Date) => value.toISOString().slice(0,10);
    const money = (value: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(value);
    doc.roundedRect(48, 45, 40, 40, 10).fill(indigo);
    doc.strokeColor('white').lineWidth(3).moveTo(76,56).lineTo(59,56).lineTo(59,74).lineTo(76,74).moveTo(59,65).lineTo(72,65).stroke();
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(19).text('Engrave Payrole', 100, 49);
    doc.fillColor(muted).font('Helvetica').fontSize(9).text('PAY STATEMENT', 100, 73);
    doc.fillColor(indigo).font('Helvetica-Bold').fontSize(11).text(slip.payRun.status, 440, 58, { width: 124, align: 'right' });
    if (slip.isSample) {
      doc.roundedRect(48, 97, 516, 31, 4).fill('#FFF3D9');
      doc.fillColor('#855A16').font('Helvetica-Bold').fontSize(10).text('SAMPLE PAYSLIP - FOR DOWNLOAD TESTING ONLY', 60, 108, { width: 492, align: 'center' });
    }
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(16).text(slip.company.name, 48, slip.isSample ? 149 : 112, { width: 516 });
    doc.font('Helvetica').fontSize(9).fillColor(muted).text(slip.company.address, { width: 516 });
    const top = Math.max(doc.y + 22, slip.isSample ? 200 : 163);
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(12).text(slip.employee.name, 48, top, { width: 245 });
    doc.font('Helvetica').fontSize(9).fillColor(muted).text(`Employee: ${slip.employee.employeeNumber}\nProvince: ${slip.employee.province}`, 48, doc.y + 6, { width: 245, lineGap: 4 });
    doc.fillColor(ink).font('Helvetica-Bold').text(`Pay date: ${date(slip.payRun.payDate)}`, 313, top, { width: 251 });
    doc.font('Helvetica').fillColor(muted).text(`Period: ${date(slip.payRun.payPeriodStart)} to ${date(slip.payRun.payPeriodEnd)}\nFrequency: ${slip.payRun.frequency.replaceAll('_',' ')}`, 313, top + 22, { width: 251, lineGap: 4 });
    let y = Math.max(top + 92, doc.y + 24);
    const heading = (label: string) => {
      doc.roundedRect(48,y,516,25,4).fill('#EFECFC');
      doc.fillColor(indigo).font('Helvetica-Bold').fontSize(10).text(label,60,y+8,{width:490}); y += 36;
    };
    const row = (label: string, value: string, bold = false) => {
      doc.fillColor(ink).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).text(label,60,y,{width:350});
      doc.text(value,420,y,{width:132,align:'right'}); y += 21;
    };
    heading('EARNINGS');
    row('Regular hours',slip.regularHours.toFixed(2)); row('Overtime hours',slip.overtimeHours.toFixed(2));
    if (slip.employee.hourlyRate !== null && slip.employee.payType === 'HOURLY') row('Hourly rate',money(Number(slip.employee.hourlyRate)));
    row('Gross pay',money(slip.grossPay),true); y += 6;
    heading('EMPLOYEE DEDUCTIONS');
    for (const [label,key] of [['CPP','cppEmployee'],['CPP2','cpp2Employee'],['EI','eiEmployee'],['Federal tax','federalTax'],['Provincial tax','provincialTax']]) row(label,money(slip[key]));
    row('Total deductions',money(slip.totalDeductions),true); y += 6;
    doc.roundedRect(48,y,516,48,6).fill(indigo);
    doc.fillColor('white').font('Helvetica-Bold').fontSize(12).text('NET PAY (CAD)',60,y+18);
    doc.fontSize(20).text(money(slip.netPay),350,y+14,{width:202,align:'right'}); y += 68;
    doc.fillColor(muted).font('Helvetica').fontSize(8).text(`Employer contributions: CPP ${money(slip.cppEmployer)} | CPP2 ${money(slip.cpp2Employer)} | EI ${money(slip.eiEmployer)}`,48,y,{width:516});
    doc.text(slip.isSample ? 'Illustrative amounts only. No payment was made. Not valid for tax or income verification.' : 'Employer contributions are separate from your deductions. Keep this statement for your records.',48,doc.y+7,{width:516});
    doc.text(`Statement reference: ${slip.id}`,48,doc.y+12,{width:516});
    doc.end();
    return { buffer: await completed, filename: `${slip.isSample ? 'sample-' : ''}payslip-${date(slip.payRun.payDate)}-${slip.id}.pdf` };
  }
}
