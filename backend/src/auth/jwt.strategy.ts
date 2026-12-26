import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma.service';
import { authFailure } from './auth-failures';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), ignoreExpiration: false, secretOrKey: config.getOrThrow<string>('JWT_SECRET'), algorithms: ['HS256'] });
  }
  async validate(payload: { sub: string; ver?: number }) {
    if (typeof payload.sub !== 'string') throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { organization: { select: { isActive: true } } } });
    if (!user) throw new UnauthorizedException();
    if (!user.organization.isActive) throw new UnauthorizedException(authFailure('WORKSPACE_INACTIVE'));
    if (!user.isActive) throw new UnauthorizedException(authFailure('ACCOUNT_INACTIVE'));
    if ((payload.ver ?? 0) !== user.tokenVersion) throw new UnauthorizedException(authFailure('SESSION_REVOKED'));
    return { id: user.id, email: user.email, organizationId: user.organizationId, role: user.role, mustChangePassword: user.mustChangePassword };
  }
}
