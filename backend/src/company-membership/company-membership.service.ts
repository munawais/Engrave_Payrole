import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CompanyRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma.service';
import { AddMemberDto } from './dto/add-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { EmployeeAccessDto } from './dto/employee-access.dto';

const safeUser = { id: true, email: true, firstName: true, lastName: true, mustChangePassword: true, isActive: true, role: true } as const;
function validatePassword(value: string) {
  if (typeof value !== 'string' || value.length < 12 || Buffer.byteLength(value) > 72 || !/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) throw new BadRequestException('Temporary password needs 12–72 bytes, uppercase and lowercase letters, a number and a symbol');
}
function present(member) {
  return { id: member.id, userId: member.userId, email: member.user.email, firstName: member.user.firstName, lastName: member.user.lastName, role: member.role, isOwner: member.isOwner, canManageRoles: member.canManageRoles, canViewPayslips: member.isOwner || member.role === 'OWNER' || member.canViewPayslips, isActive: member.isActive, userIsActive: member.user.isActive, userRole: member.user.role, mustChangePassword: member.user.mustChangePassword, assignedAt: member.assignedAt };
}

@Injectable()
export class CompanyMembershipService {
  constructor(private readonly prisma: PrismaService) {}
  private async ensureCompany(companyId: string, organizationId: string) {
    if (!await this.prisma.company.findFirst({ where: { id: companyId, organizationId, isActive: true } })) throw new NotFoundException('Company not found');
  }
  private async actor(companyId: string, userId: string) {
    const member = await this.prisma.companyMembership.findFirst({ where: { userId, companyId, isActive: true }, include: { user: { select: { role: true } } } });
    if (!member) throw new ForbiddenException('You do not have access to this company');
    return member;
  }
  private async manager(companyId: string, userId: string) {
    const member = await this.actor(companyId, userId);
    if (!member.isOwner && !member.canManageRoles && member.user.role !== 'ADMIN') throw new ForbiddenException('Only workspace admins or role managers can manage members');
    return member;
  }
  private async admin(companyId: string, userId: string) {
    const member = await this.actor(companyId, userId);
    if (!member.isOwner && member.role !== 'OWNER' && member.user.role !== 'ADMIN') throw new ForbiddenException('Only workspace admins can manage employee logins and payslip permissions');
    return member;
  }
  async listMembers(companyId: string, organizationId: string, userId: string) {
    await this.ensureCompany(companyId, organizationId); const actor = await this.actor(companyId,userId);
    const members = await this.prisma.companyMembership.findMany({ where: { companyId, ...(!actor.isOwner && !actor.canManageRoles && actor.user.role !== 'ADMIN' ? { isActive: true } : {}) }, include: { user: { select: safeUser } }, orderBy: [{ isOwner: 'desc' }, { assignedAt: 'asc' }] });
    return members.map(present);
  }
  async addMember(companyId: string, organizationId: string, actorUserId: string, dto: AddMemberDto) {
    await this.ensureCompany(companyId,organizationId); const actor = await this.manager(companyId,actorUserId);
    if (dto.role as string === 'EMPLOYEE_SELF_SERVICE') throw new BadRequestException('Use employee access to link an employee login');
    if (dto.role === 'OWNER' && !actor.isOwner) throw new ForbiddenException('Only owners can grant ownership');
    if (dto.canViewPayslips !== undefined) await this.admin(companyId,actorUserId);
    if (!dto.firstName?.trim() || !dto.lastName?.trim()) throw new BadRequestException('First and last name are required');
    validatePassword(dto.temporaryPassword);
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new BadRequestException('A user already exists with this email');
    const passwordHash = await bcrypt.hash(dto.temporaryPassword,12);
    const member = await this.prisma.$transaction(async tx => {
      const user = await tx.user.create({ data: { email, passwordHash, firstName: dto.firstName.trim(), lastName: dto.lastName.trim(), organizationId, role: dto.role === 'OWNER' ? 'ADMIN' : 'EMPLOYEE', mustChangePassword: true, invitedByUserId: actorUserId } });
      return tx.companyMembership.create({ data: { companyId, userId: user.id, role: dto.role, isOwner: dto.role === 'OWNER', canManageRoles: dto.role === 'OWNER', canViewPayslips: dto.canViewPayslips ?? false, assignedByUserId: actorUserId }, include: { user: { select: safeUser } } });
    });
    return { ...present(member), message: 'User created. Share the temporary password securely; it must be changed at first sign-in.' };
  }
  async updateMember(companyId: string, organizationId: string, actorUserId: string, membershipId: string, dto: UpdateMemberDto) {
    await this.ensureCompany(companyId, organizationId); const actor = await this.manager(companyId, actorUserId);
    const member = await this.prisma.companyMembership.findFirst({ where: { id: membershipId, companyId }, include: { user: { select: { organizationId: true, role: true, email: true, isActive: true } } } });
    if (!member || member.user.organizationId !== organizationId) throw new NotFoundException('Membership not found');
    const profileChanged = dto.firstName !== undefined || dto.lastName !== undefined || dto.email !== undefined;
    if (profileChanged || dto.userIsActive !== undefined) {
      await this.admin(companyId,actorUserId);
      if (member.isOwner || member.user.role === 'ADMIN' || member.user.role === 'PLATFORM_ADMIN') throw new ForbiddenException('Administrator accounts cannot be edited or deactivated here');
      if (member.role === 'EMPLOYEE_SELF_SERVICE' && (dto.firstName !== undefined || dto.lastName !== undefined)) throw new BadRequestException('Edit employee names on their employee profile');
      if (member.userId === actorUserId && dto.userIsActive === false) throw new BadRequestException('You cannot deactivate your own account');
      if (dto.email && dto.email !== member.user.email) {
        const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
        if (existing && existing.id !== member.userId) throw new ConflictException('This email is already in use');
      }
    }
    if (member.role === 'EMPLOYEE_SELF_SERVICE') await this.admin(companyId,actorUserId);
    if (member.userId === actorUserId && dto.isActive === false) throw new BadRequestException('You cannot revoke your own access');
    if (member.isOwner && !actor.isOwner) throw new ForbiddenException('Only owners can change another owner');
    if (dto.role === 'OWNER' && !actor.isOwner) throw new ForbiddenException('Only owners can grant ownership');
    if (member.isOwner && (dto.role && dto.role !== 'OWNER' || dto.isActive === false)) throw new BadRequestException('Owner access cannot be revoked through this endpoint');
    if (dto.role && (dto.role === 'EMPLOYEE_SELF_SERVICE') !== (member.role === 'EMPLOYEE_SELF_SERVICE')) throw new BadRequestException('Employee logins cannot be converted to or from workspace staff');
    if (dto.canViewPayslips !== undefined) {
      await this.admin(companyId,actorUserId);
      if (member.role === 'EMPLOYEE_SELF_SERVICE') throw new BadRequestException('Employee accounts always access only their own payslips');
    }
    const data: { role?: CompanyRole; isOwner?: boolean; canManageRoles?: boolean; isActive?: boolean; canViewPayslips?: boolean } = {};
    if (dto.role !== undefined) Object.assign(data,{ role: dto.role, isOwner: dto.role === 'OWNER', canManageRoles: dto.role === 'OWNER' });
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.canViewPayslips !== undefined) data.canViewPayslips = dto.canViewPayslips;
    return this.prisma.$transaction(async tx => {
      if (profileChanged || dto.userIsActive !== undefined) {
        await tx.user.update({ where: { id: member.userId }, data: {
          ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
          ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.userIsActive !== undefined ? { isActive: dto.userIsActive } : {}),
          ...(dto.email && dto.email !== member.user.email || dto.userIsActive !== undefined && dto.userIsActive !== member.user.isActive ? { tokenVersion: { increment: 1 } } : {}),
        } });
      }
      const updated = await tx.companyMembership.update({ where: { id: membershipId }, data, include: { user: { select: safeUser } } });
      await tx.auditEvent.create({ data: { organizationId, companyId, actorUserId, action: 'COMPANY_MEMBER_UPDATED', entityType: 'CompanyMembership', entityId: membershipId, afterData: { ...dto } } });
      return present(updated);
    });
  }
  async employeeAccess(companyId: string, organizationId: string, actorUserId: string) {
    await this.ensureCompany(companyId,organizationId); await this.admin(companyId,actorUserId);
    const employees = await this.prisma.employee.findMany({ where: { companyId }, select: { id: true, firstName: true, lastName: true, employeeNumber: true, isActive: true, user: { select: { email: true, isActive: true, mustChangePassword: true, companyMemberships: { where: { companyId }, select: { id: true, isActive: true } } } } }, orderBy: [{ firstName: 'asc' }, { id: 'asc' }] });
    return employees.map(e => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, employeeNumber: e.employeeNumber, isActive: e.isActive, login: e.user ? { email: e.user.email, isActive: e.user.isActive && !!e.user.companyMemberships[0]?.isActive, membershipId: e.user.companyMemberships[0]?.id, mustChangePassword: e.user.mustChangePassword } : null }));
  }
  async createEmployeeAccess(companyId: string, organizationId: string, actorUserId: string, dto: EmployeeAccessDto) {
    await this.ensureCompany(companyId,organizationId); await this.admin(companyId,actorUserId);
    validatePassword(dto.temporaryPassword);
    const employee = await this.prisma.employee.findFirst({ where: { id: dto.employeeId, companyId } });
    if (!employee) throw new NotFoundException('Employee not found in this company');
    if (employee.userId) throw new BadRequestException('This employee already has a linked login');
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new BadRequestException('This email is already in use');
    const passwordHash = await bcrypt.hash(dto.temporaryPassword,12);
    return this.prisma.$transaction(async tx => {
      const user = await tx.user.create({ data: { email, passwordHash, firstName: employee.firstName, lastName: employee.lastName, organizationId, role: 'EMPLOYEE_SELF_SERVICE', mustChangePassword: true, invitedByUserId: actorUserId } });
      const linked = await tx.employee.updateMany({ where: { id: employee.id, companyId, userId: null }, data: { userId: user.id } });
      if (linked.count !== 1) throw new BadRequestException('Employee already has a linked login');
      await tx.companyMembership.create({ data: { companyId, userId: user.id, role: 'EMPLOYEE_SELF_SERVICE', assignedByUserId: actorUserId } });
      return { email: user.email, employeeId: employee.id, mustChangePassword: true };
    });
  }
}
