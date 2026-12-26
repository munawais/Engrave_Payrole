import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { Prisma } from '@prisma/client';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const status = error.code === 'P2025' ? 404 : ['P2002', 'P2003', 'P2034'].includes(error.code) ? 409 : 500;
    const message = status === 404 ? 'Record not found' : status === 409 ? 'The request conflicts with existing data. Refresh and try again.' : 'Unable to complete the request';
    host.switchToHttp().getResponse().status(status).json({ statusCode: status, message });
  }
}
