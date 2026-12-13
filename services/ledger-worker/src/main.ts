import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import {
  type AppEnv,
  SWAGGER_PATH,
  TimedExpressAdapter,
  applyHttpServerTimeouts,
  isSwaggerEnabled,
  readHttpServerTimeouts,
  readPackageVersion,
  setupSwagger,
} from '@payops/common';

async function bootstrap(): Promise<void> {
  // bufferLogs: hold boot logs until the Pino logger is ready so everything is JSON.
  // TimedExpressAdapter: the HTTP server enforces its timeouts every 1 s instead of every 30 s.
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    new TimedExpressAdapter(),
    { bufferLogs: true },
  );
  app.useLogger(app.get(Logger));
  // Don't advertise the framework in every response.
  app.disable('x-powered-by');
  // Run onModuleDestroy / close the server on SIGTERM so Kubernetes can drain the pod.
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const appEnv = config.getOrThrow<AppEnv>('APP_ENV');
  const docsEnabled = isSwaggerEnabled(appEnv);
  if (docsEnabled) {
    setupSwagger(app, {
      title: 'PayOps Ledger Worker',
      description:
        'Consumes payment events from the queue and records them in the double-entry ledger. ' +
        'Serves the operations endpoints: ledger transactions, merchant balances and dead letters.',
      // __dirname is dist/ at runtime; package.json sits one level up.
      version: readPackageVersion(join(__dirname, '..')),
    });
  }

  // Set before listen() so every connection gets them.
  applyHttpServerTimeouts(app.getHttpServer(), readHttpServerTimeouts(config));

  const port = config.getOrThrow<number>('PORT');
  await app.listen(port);

  // The server binds all interfaces; localhost is the address that's useful to click locally.
  const baseUrl = `http://localhost:${port}`;
  const logger = app.get(Logger);
  logger.log(`Ledger worker listening on ${baseUrl} (APP_ENV=${appEnv})`, 'Bootstrap');
  if (docsEnabled) {
    logger.log(`Swagger docs at ${baseUrl}/${SWAGGER_PATH}`, 'Bootstrap');
  }
}

void bootstrap();
