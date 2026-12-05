import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppEnv } from './config/env.validation';

export const SWAGGER_PATH = 'docs';

/** Never serve API docs where real traffic lives: they only help an attacker map the API. */
const DOCS_ENABLED_IN: ReadonlySet<AppEnv> = new Set([
  AppEnv.Local,
  AppEnv.Development,
  AppEnv.Staging,
]);

export function isSwaggerEnabled(appEnv: AppEnv): boolean {
  return DOCS_ENABLED_IN.has(appEnv);
}

/** Version from package.json; works from both src/ (tests) and dist/ (runtime). */
function readVersion(): string {
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as {
    version: string;
  };
  return pkg.version;
}

/** Serves Swagger UI at /docs and the raw OpenAPI document at /docs-json. */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('PayOps Webhook API')
    .setDescription('Ingests payment-provider webhooks and hands them to the ledger pipeline.')
    .setVersion(readVersion())
    .addTag('webhooks', 'Inbound payment-provider events')
    .addTag('health', 'Liveness and readiness probes')
    .addTag('metrics', 'Prometheus scrape endpoint')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
  });
}
