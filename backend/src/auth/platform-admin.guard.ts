import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const user = context.switchToHttp().getRequest().user;
    if (user?.role !== 'PLATFORM_ADMIN' || user.mustChangePassword) throw new ForbiddenException('Only platform administrators can create or manage workspaces');
    return true;
  }
}
