import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { applyHttpServerTimeouts } from './common/http/http-server-timeouts';
import { TimedExpressAdapter } from './common/http/timed-express-adapter';
import {
  type AppEnv,
  SWAGGER_PATH,
  isSwaggerEnabled,
  readPackageVersion,
  setupSwagger,
} from '@payops/common';

async function bootstrap(): Promise<void> {
  // bufferLogs: hold boot logs until the Pino logger is ready so everything is JSON.
  // TimedExpressAdapter: same as Nest's, but the HTTP server enforces timeouts every 1 s
  // instead of every 30 s (see http-server-timeouts.ts).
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
      title: 'PayOps Webhook API',
      description: 'Ingests payment-provider webhooks and hands them to the ledger pipeline.',
      // __dirname is dist/ at runtime; package.json sits one level up.
      version: readPackageVersion(join(__dirname, '..')),
      tags: [['webhooks', 'Inbound payment-provider events']],
    });
  }

  // Set before listen() so every connection gets them.
  applyHttpServerTimeouts(app.getHttpServer(), {
    headersTimeoutMs: config.getOrThrow<number>('HTTP_HEADERS_TIMEOUT_MS'),
    requestTimeoutMs: config.getOrThrow<number>('HTTP_REQUEST_TIMEOUT_MS'),
    keepAliveTimeoutMs: config.getOrThrow<number>('HTTP_KEEP_ALIVE_TIMEOUT_MS'),
  });

  const port = config.getOrThrow<number>('PORT');
  await app.listen(port);

  // The server binds all interfaces; localhost is the address that's useful to click locally.
  const baseUrl = `http://localhost:${port}`;
  const logger = app.get(Logger);
  logger.log(`API listening on ${baseUrl} (APP_ENV=${appEnv})`, 'Bootstrap');
  if (docsEnabled) {
    logger.log(`Swagger docs at ${baseUrl}/${SWAGGER_PATH}`, 'Bootstrap');
  }
}

void bootstrap();
