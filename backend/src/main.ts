import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(Number(process.env.PORT || 3001), '0.0.0.0');
  Logger.log('Payroll API is listening', 'Bootstrap');
}
bootstrap().catch(() => {
  Logger.error('Payroll API failed to start. Check environment configuration and database availability.', undefined, 'Bootstrap');
  process.exitCode = 1;
});
