import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthModule, MetricsModule, createLoggerModule } from '@payops/common';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    createLoggerModule(),
    HealthModule,
    MetricsModule,
  ],
})
export class AppModule {}
