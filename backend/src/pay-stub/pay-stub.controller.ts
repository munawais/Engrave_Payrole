import { Controller, Get, Header, Param, Query, Res, UseGuards, Request, StreamableFile } from '@nestjs/common';
import { Response } from 'express';
import { PayStubService } from './pay-stub.service';
import { PayslipPdfQueryDto, PayslipQueryDto } from './payslip-query.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('pay-stubs')
@UseGuards(JwtAuthGuard)
export class PayStubController {
  constructor(private readonly service: PayStubService) {}
  @Get('access')
  @Header('Cache-Control', 'no-store')
  access(@Request() req) { return this.service.access(req.user); }
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Request() req, @Query() query: PayslipQueryDto) { return this.service.list(req.user, query); }
  @Get(':payRunLineId/details')
  @Header('Cache-Control', 'no-store')
  details(@Request() req, @Param('payRunLineId') id: string) { return this.service.details(id, req.user); }
  @Get(':payRunLineId/pdf')
  pdf(@Request() req, @Param('payRunLineId') id: string, @Query() query: PayslipPdfQueryDto, @Res({ passthrough: true }) res: Response) { return this.stream(id, req.user, res, query.disposition); }
  @Get(':payRunLineId')
  legacy(@Request() req, @Param('payRunLineId') id: string, @Res({ passthrough: true }) res: Response) { return this.stream(id, req.user, res, 'attachment'); }
  private async stream(id: string, actor, res: Response, disposition: string) {
    const pdf = await this.service.generatePayStub(id, actor);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(pdf.buffer, { type: 'application/pdf', disposition: `${disposition}; filename="${pdf.filename}"` });
  }
}
