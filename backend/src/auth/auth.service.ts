import { Injectable, UnauthorizedException, ConflictException, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma.service';
import { RegisterDto, LoginDto, ChangePasswordDto } from './dto/auth.dto';
import { DeleteWorkspaceDto, UpdateWorkspaceDto } from './dto/workspace.dto';
import { authFailure } from './auth-failures';
import { UpdateProfileDto } from './dto/profile.dto';
import { parseDate } from '../date';

@Injectable()
export class AuthService {
  constructor(private readonly jwtService: JwtService, private readonly prisma: PrismaService) {}
  private publicUser(user: User) {
    return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, organizationId: user.organizationId, role: user.role, mustChangePassword: user.mustChangePassword };
  }
  private publicProfile(user: User) {
    return { ...this.publicUser(user), dateOfBirth: user.dateOfBirth?.toISOString().slice(0,10) ?? null, contactNumber: user.contactNumber };
  }
  private async activeAccount(userId: string, db: Prisma.TransactionClient = this.prisma) {
    const user = await db.user.findUnique({ where: { id: userId }, include: { organization: { select: { isActive: true } } } });
    if (!user) throw new UnauthorizedException();
    if (!user.organization.isActive) throw new UnauthorizedException(authFailure('WORKSPACE_INACTIVE'));
    if (!user.isActive) throw new UnauthorizedException(authFailure('ACCOUNT_INACTIVE'));
    return user;
  }
  private async session(user: User) {
    return {
      user: this.publicUser(user),
      accessToken: await this.jwtService.signAsync({ sub: user.id, ver: user.tokenVersion }),
    };
  }
  async getOwnProfile(userId: string) {
    return this.publicProfile(await this.activeAccount(userId));
  }

  async updateOwnProfile(userId: string, dto: UpdateProfileDto) {
    const verified = await this.activeAccount(userId);
    if (verified.mustChangePassword) throw new ForbiddenException('Change your temporary password before editing your profile');
    if (!['firstName','lastName','email','dateOfBirth','contactNumber'].some(key => dto[key] !== undefined)) throw new BadRequestException('Provide at least one profile detail');
    const emailChanged = dto.email !== undefined && dto.email !== verified.email;
    if (emailChanged && (!dto.currentPassword || !await bcrypt.compare(dto.currentPassword, verified.passwordHash))) throw new BadRequestException('Enter your correct current password to change your email');
    let dateOfBirth: Date | null | undefined;
    if (dto.dateOfBirth !== undefined) {
      dateOfBirth = dto.dateOfBirth === null ? null : parseDate(dto.dateOfBirth, 'date of birth');
      const today = new Date(); today.setUTCHours(0,0,0,0);
      if (dateOfBirth && (dateOfBirth.getUTCFullYear() < 1900 || dateOfBirth > today)) throw new BadRequestException('Date of birth must be between 1900 and today');
    }
    if (dto.contactNumber) {
      const digits = dto.contactNumber.replace(/\D/g,'').length;
      if (digits < 7 || digits > 15) throw new BadRequestException('Contact number must contain 7 to 15 digits');
    }
    const data: Prisma.UserUpdateInput = {
      ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
      ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
      ...(dto.email !== undefined ? { email: dto.email } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
      ...(dto.contactNumber !== undefined ? { contactNumber: dto.contactNumber } : {}),
      ...(emailChanged ? { tokenVersion: { increment: 1 } } : {}),
    };
    try {
      const updated = await this.prisma.$transaction(async db => {
        await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        const current = await this.activeAccount(userId, db);
        if (current.tokenVersion !== verified.tokenVersion || current.passwordHash !== verified.passwordHash) throw new UnauthorizedException(authFailure('SESSION_REVOKED'));
        const user = await db.user.update({ where: { id: userId }, data });
        // Employee self-service personal details stay consistent with their own linked profile.
        if (user.role === 'EMPLOYEE_SELF_SERVICE' && (dto.firstName !== undefined || dto.lastName !== undefined || dateOfBirth !== undefined)) await db.employee.updateMany({ where: { userId, company: { organizationId: user.organizationId } }, data: {
          ...(dto.firstName !== undefined ? { firstName: user.firstName } : {}),
          ...(dto.lastName !== undefined ? { lastName: user.lastName } : {}),
          ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
        } });
        await db.auditEvent.create({ data: { organizationId: user.organizationId, actorUserId: userId, action: 'PROFILE_UPDATED', entityType: 'User', entityId: userId, afterData: { fields: Object.keys(dto).filter(key=>key!=='currentPassword'), emailChanged } } });
        return user;
      });
      return { ...await this.session(updated), profile: this.publicProfile(updated) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This email is already in use');
      throw error;
    }
  }

  async assertPlatformAdmin(actorUserId: string) {
    const actor = actorUserId ? await this.prisma.user.findUnique({ where: { id: actorUserId }, include: { organization: { select: { isActive: true } } } }) : null;
    if (!actor?.isActive || !actor.organization.isActive || actor.role !== 'PLATFORM_ADMIN' || actor.mustChangePassword) throw new ForbiddenException('Only platform administrators can create or manage workspaces');
    return actor;
  }

  async listWorkspaces(actorUserId: string) {
    const actor = await this.assertPlatformAdmin(actorUserId);
    return this.prisma.organization.findMany({
      where: { id: { not: actor.organizationId }, users: { none: { role: 'PLATFORM_ADMIN' } } },
      select: {
        id: true, name: true, slug: true, plan: true, isActive: true, createdAt: true,
        _count: { select: { companies: true, users: true } },
        users: { where: { role: 'ADMIN', isActive: true }, select: { id: true, firstName: true, lastName: true, email: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async managedWorkspace(db: Prisma.TransactionClient, id: string, actorOrganizationId: string) {
    const workspace = await db.organization.findFirst({
      where: { id, users: { none: { role: 'PLATFORM_ADMIN' } } },
      select: { id: true, name: true, slug: true, plan: true, isActive: true, createdAt: true, _count: { select: { users: true, companies: true } } },
    });
    if (id === actorOrganizationId || !workspace) throw new NotFoundException('Workspace not found or reserved for platform administration');
    return workspace;
  }

  async getWorkspace(actorUserId: string, id: string) {
    const actor = await this.assertPlatformAdmin(actorUserId);
    const workspace = await this.managedWorkspace(this.prisma, id, actor.organizationId);
    const [administrators, companies] = await Promise.all([
      this.prisma.user.findMany({ where: { organizationId: id, role: 'ADMIN' }, select: { id: true, email: true, firstName: true, lastName: true, isActive: true, mustChangePassword: true }, orderBy: { createdAt: 'asc' }, take: 10 }),
      this.prisma.company.findMany({ where: { organizationId: id }, select: { id: true, name: true, province: true, isActive: true }, orderBy: { name: 'asc' }, take: 20 }),
    ]);
    return { ...workspace, administrators, companies, canDelete: workspace._count.companies === 0 && !workspace.isActive };
  }

  async updateWorkspace(actorUserId: string, id: string, dto: UpdateWorkspaceDto) {
    const actor = await this.assertPlatformAdmin(actorUserId);
    if (dto.name === undefined && dto.isActive === undefined) throw new BadRequestException('Provide a workspace name or status');
    return this.prisma.$transaction(async db => {
      await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${id} FOR UPDATE`;
      const before = await this.managedWorkspace(db, id, actor.organizationId);
      const workspace = await db.organization.update({ where: { id }, data: { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}) }, select: { id: true, name: true, isActive: true } });
      // Deactivated workspace sessions stay revoked even after the workspace is reactivated.
      if (before.isActive !== workspace.isActive) await db.user.updateMany({ where: { organizationId: id }, data: { tokenVersion: { increment: 1 } } });
      await db.auditEvent.create({ data: { organizationId: actor.organizationId, actorUserId, action: 'WORKSPACE_UPDATED', entityType: 'Organization', entityId: id, beforeData: { name: before.name, isActive: before.isActive }, afterData: { name: workspace.name, isActive: workspace.isActive } } });
      return workspace;
    });
  }

  async deleteWorkspace(actorUserId: string, id: string, dto: DeleteWorkspaceDto) {
    const actor = await this.assertPlatformAdmin(actorUserId);
    return this.prisma.$transaction(async db => {
      // Also blocks concurrent company creation while the empty-workspace check runs.
      await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${id} FOR UPDATE`;
      const workspace = await this.managedWorkspace(db, id, actor.organizationId);
      if (dto.confirmationName !== workspace.name) throw new BadRequestException('Type the exact workspace name to confirm deletion');
      if (workspace.isActive) throw new ConflictException('Deactivate the workspace before deleting it');
      if (workspace._count.companies) throw new ConflictException('Workspaces containing company or payroll records cannot be deleted. Keep the workspace inactive to preserve its records.');
      // Keep the deletion audit in the platform organization after target records are removed.
      await db.auditEvent.create({ data: { organizationId: actor.organizationId, actorUserId, action: 'WORKSPACE_DELETED', entityType: 'Organization', entityId: id, beforeData: { name: workspace.name, userCount: workspace._count.users } } });
      await db.organization.delete({ where: { id } });
      return { id, name: workspace.name, deleted: true };
    });
  }

  async register(dto: RegisterDto, actorUserId: string) {
    await this.assertPlatformAdmin(actorUserId);
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      return await this.prisma.$transaction(async tx => {
        const workspace = await tx.organization.create({ data: { name: dto.organizationName.trim(), slug: randomUUID() } });
        const user = await tx.user.create({ data: { email, passwordHash, firstName: dto.firstName.trim(), lastName: dto.lastName.trim(), organizationId: workspace.id, role: 'ADMIN', mustChangePassword: true, invitedByUserId: actorUserId } });
        await tx.auditEvent.create({ data: { organizationId: workspace.id, actorUserId, action: 'WORKSPACE_CREATED', entityType: 'Organization', entityId: workspace.id, afterData: { name: workspace.name, adminUserId: user.id } } });
        return { workspace, admin: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, organizationId: user.organizationId, role: user.role, mustChangePassword: user.mustChangePassword } };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('User with this email already exists');
      throw error;
    }
  }
  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.trim().toLowerCase() }, include: { organization: { select: { isActive: true } } } });
    // Explain deactivation only after verifying the credentials.
    if (!user || !await bcrypt.compare(dto.password, user.passwordHash)) throw new UnauthorizedException('Invalid credentials');
    if (!user.organization.isActive) throw new ForbiddenException(authFailure('WORKSPACE_INACTIVE', 403));
    if (!user.isActive) throw new UnauthorizedException(authFailure('ACCOUNT_INACTIVE'));
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.session(user);
  }
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const verified = await this.activeAccount(userId);
    if (!await bcrypt.compare(dto.currentPassword, verified.passwordHash)) throw new BadRequestException('Invalid current password');
    if (dto.currentPassword === dto.newPassword) throw new BadRequestException('Choose a different password');
    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    const updated = await this.prisma.$transaction(async db => {
      await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const current = await this.activeAccount(userId, db);
      if (current.tokenVersion !== verified.tokenVersion || current.passwordHash !== verified.passwordHash) throw new UnauthorizedException(authFailure('SESSION_REVOKED'));
      const user = await db.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } } });
      await db.auditEvent.create({ data: { organizationId: user.organizationId, actorUserId: userId, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: userId } });
      return user;
    });
    return this.session(updated);
  }
}
