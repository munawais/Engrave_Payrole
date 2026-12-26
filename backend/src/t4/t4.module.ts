import { Module } from '@nestjs/common';
import { T4Controller } from './t4.controller';
import { T4Service } from './t4.service';

@Module({
  controllers: [T4Controller],
  providers: [T4Service],
  exports: [T4Service],
})
export class T4Module {}