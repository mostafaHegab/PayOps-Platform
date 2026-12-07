import { type DynamicModule, Module } from '@nestjs/common';
import { RedisService } from './redis.service';

/**
 * Register once in the AppModule: `RedisModule.forRoot()`. Global, so any feature module
 * can inject RedisService; one client per process.
 */
@Module({})
export class RedisModule {
  static forRoot(): DynamicModule {
    return {
      module: RedisModule,
      global: true,
      providers: [RedisService],
      exports: [RedisService],
    };
  }
}
