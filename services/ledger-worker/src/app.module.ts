import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  HealthModule,
  MetricsModule,
  createLoggerModule,
  provideTimeoutInterceptor,
} from '@payops/common';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    createLoggerModule(),
    HealthModule,
    MetricsModule,
  ],
  // Global, so every HTTP route (probes, metrics) is bounded by HANDLER_TIMEOUT_MS.
  providers: [provideTimeoutInterceptor()],
})
export class AppModule {}
