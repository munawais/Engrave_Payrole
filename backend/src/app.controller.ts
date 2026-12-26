import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma.service';
@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}
  @Get('health') getHealth() { return { status: 'ok' }; }
  @Get('ready') async ready() {
    try { await this.prisma.$queryRaw`SELECT 1`; return { status: 'ok' }; }
    catch { throw new ServiceUnavailableException('Database unavailable'); }
  }
}
