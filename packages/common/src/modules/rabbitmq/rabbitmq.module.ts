import { type DynamicModule, Module } from '@nestjs/common';
import type { RabbitmqModuleOptions } from './rabbitmq.interfaces';
import { RABBITMQ_OPTIONS, RabbitmqService } from './rabbitmq.service';

/**
 * Register once in the AppModule: `RabbitmqModule.forRoot({ exchanges: [...], queues: [...] })`.
 * Global, so any feature module can inject RabbitmqService without importing this module;
 * one connection per process instead of one per importing module.
 */
@Module({})
export class RabbitmqModule {
  static forRoot(options: RabbitmqModuleOptions): DynamicModule {
    return {
      module: RabbitmqModule,
      global: true,
      providers: [{ provide: RABBITMQ_OPTIONS, useValue: options }, RabbitmqService],
      exports: [RabbitmqService],
    };
  }
}
