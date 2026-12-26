import { BadRequestException, ExecutionContext, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PrismaService } from '../prisma.service';

const PAYROLL_READ = ['OWNER', 'PAYROLL_CLERK', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER', 'ACCOUNTANT', 'AUDITOR'];
const PAYROLL_WRITE = ['OWNER', 'PAYROLL_CLERK', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER'];

// Resolve the company from the persisted resource rather than trusting a client companyId.
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly prisma: PrismaService) { super(); }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const req = context.switchToHttp().getRequest();
    const resource = String(req.route.path).replace(/^\/api\//, '').split('/')[0];
    const read = ['GET', 'HEAD'].includes(req.method);
    if (resource === 'auth') return true;
    if (req.user.mustChangePassword) throw new ForbiddenException('Change your temporary password before accessing payroll');
    // Payslip services resolve fresh membership and the linked employee for every request.
    if (resource === 'pay-stubs') return true;
    if (req.user.role === 'EMPLOYEE_SELF_SERVICE') throw new ForbiddenException('Employee accounts can only access their own payslips');
    if (resource === 'admin') {
      if (req.user.role !== 'PLATFORM_ADMIN') throw new ForbiddenException('Only platform administrators can manage workspaces');
      return true;
    }
    if (resource === 'companies' && req.method === 'POST' && !req.params.companyId) {
      if (req.user.role !== 'ADMIN') throw new ForbiddenException('Only organization administrators can create companies');
      return true;
    }
    const memberships = await this.prisma.companyMembership.findMany({
      where: { userId: req.user.id, isActive: true, company: { organizationId: req.user.organizationId, isActive: true } },
    });
    req.user.payslipCompanyIds = memberships.filter(m => m.role !== 'EMPLOYEE_SELF_SERVICE' && (m.isOwner || m.role === 'OWNER' || req.user.role === 'ADMIN' || m.canViewPayslips)).map(m => m.companyId);
    let allowed = read ? PAYROLL_READ : PAYROLL_WRITE;
    if (['employees', 'time-entries', 'pay-period-hours', 'roe'].includes(resource)) allowed = read ? [...PAYROLL_READ, 'HR_MANAGER'] : [...PAYROLL_WRITE, 'HR_MANAGER'];
    if (resource === 'company-pay-periods' && read) allowed = [...PAYROLL_READ, 'HR_MANAGER'];
    if (resource === 'companies') allowed = read ? [...PAYROLL_READ, 'HR_MANAGER'] : ['OWNER'];
    if (resource === 'companies' && req.params.companyId) allowed = memberships.map(m => m.role);
    if (resource === 't4' || resource === 'remittances' || /\/(finalize|mark-paid)$/.test(req.path)) allowed = read ? PAYROLL_READ : ['OWNER', 'PAYROLL_SUPERVISOR', 'ACCOUNTS_MANAGER'];
    const accessible = memberships.filter(m => allowed.includes(m.role));
    req.user.companyIds = accessible.map(m => m.companyId);
    const ids = new Set<string>();
    for (const value of [req.params.companyId, req.query.companyId, req.body?.companyId]) {
      if (value !== undefined) {
        if (typeof value !== 'string' || !value) throw new BadRequestException('A valid companyId is required');
        ids.add(value);
      }
    }
    if (resource === 'companies' && req.params.id) ids.add(req.params.id);
    for (const employeeId of [req.query.employeeId, req.body?.employeeId]) {
      if (employeeId !== undefined) {
        if (typeof employeeId !== 'string') throw new BadRequestException('A valid employeeId is required');
        const employee = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { companyId: true } });
        if (!employee) throw new NotFoundException('Employee not found');
        ids.add(employee.companyId);
      }
    }
    const id = req.params.id || req.params.payRunLineId;
    if (id && resource !== 'companies') {
      let record: { companyId?: string; employee?: { companyId: string }; payRun?: { companyId: string } };
      const where = { id };
      switch (resource) {
        case 'employees': record = await this.prisma.employee.findUnique({ where, select: { companyId: true } }); break;
        case 'pay-runs': record = await this.prisma.payRun.findUnique({ where, select: { companyId: true } }); break;
        case 'time-entries': record = await this.prisma.timeEntry.findUnique({ where, select: { employee: { select: { companyId: true } } } }); break;
        case 'pay-period-hours': record = await this.prisma.payPeriodHours.findUnique({ where, select: { employee: { select: { companyId: true } } } }); break;
        case 'remittances': record = await this.prisma.remittance.findUnique({ where, select: { companyId: true } }); break;
        case 't4': record = await this.prisma.t4Slip.findUnique({ where, select: { companyId: true } }); break;
        case 'roe': record = await this.prisma.rOE.findUnique({ where, select: { companyId: true } }); break;
        case 'pay-stubs': record = await this.prisma.payRunLine.findUnique({ where, select: { payRun: { select: { companyId: true } } } }); break;
        default: throw new ForbiddenException('Resource access is not configured');
      }
      if (!record) throw new NotFoundException('Record not found');
      ids.add(record.companyId || record.employee?.companyId || record.payRun?.companyId);
    }
    for (const companyId of ids) {
      if (!req.user.companyIds.includes(companyId)) throw new ForbiddenException('You do not have permission to access this company or perform this action');
    }
    if (!ids.size && !read) throw new BadRequestException('A company resource is required');
    return true;
  }
}
