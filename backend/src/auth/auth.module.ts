import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AdminWorkspacesController } from './admin-workspaces.controller';
import { AuthController } from './auth.controller';
import { PlatformAdminGuard } from './platform-admin.guard';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [JwtModule.registerAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService) => ({ secret: config.getOrThrow<string>('JWT_SECRET'), signOptions: { expiresIn: '1h' } }),
  })],
  controllers: [AuthController, AdminWorkspacesController], providers: [AuthService, JwtStrategy, PlatformAdminGuard], exports: [AuthService],
})
export class AuthModule {}
