import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { HealthModule, MetricsModule, createLoggerModule } from '@payops/common';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { validateEnv } from './config/env.validation';
import { WebhooksModule } from './modules/webhooks/webhooks.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    // Never log signatures.
    createLoggerModule({ redact: ['req.headers["x-payment-signature"]'] }),
    HealthModule,
    MetricsModule,
    WebhooksModule,
  ],
  providers: [
    {
      // Validates every @Body()/@Query()/@Param() against its DTO (400 on failure).
      // whitelist: strip properties without decorators (providers add fields over time; we
      //   don't reject them, we just don't let them through to handlers).
      // transform: handlers receive real DTO instances, not plain objects.
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, transform: true }),
    },
    // Global, so every route (health probes included) is bounded. A provider rather than
    // app.useGlobalInterceptors() so it gets config via DI and also applies in e2e tests.
    {
      provide: APP_INTERCEPTOR,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new TimeoutInterceptor(config.getOrThrow<number>('HANDLER_TIMEOUT_MS')),
    },
  ],
})
export class AppModule {}
