import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

/**
 * /healthz and /readyz. DatabaseModule, RedisModule and RabbitmqModule are global, so
 * HealthService finds whichever of them the app registered and checks only those.
 */
@Module({ controllers: [HealthController], providers: [HealthService] })
export class HealthModule {}
