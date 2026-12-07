import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppEnv } from '../config/enums';

export const SWAGGER_PATH = 'docs';

/** Never serve API docs where real traffic lives: they only help an attacker map the API. */
const DOCS_ENABLED_IN: ReadonlySet<AppEnv> = new Set([
  AppEnv.Local,
  AppEnv.Development,
  AppEnv.Staging,
]);

/**
 * Whether Swagger UI should be served in this deployment.
 * @param appEnv The deployment (APP_ENV).
 * @returns true for local, development and staging only.
 */
export function isSwaggerEnabled(appEnv: AppEnv): boolean {
  return DOCS_ENABLED_IN.has(appEnv);
}

/** `version` from the package.json in `dir` (pass the service root). */
export function readPackageVersion(dir: string): string {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string };
  return pkg.version;
}

export interface SwaggerOptions {
  title: string;
  description: string;
  version: string;
  /** Service-specific tags as [name, description]. health and metrics are always added. */
  tags?: [name: string, description: string][];
}

/** Serves Swagger UI at /docs and the raw OpenAPI document at /docs-json. */
export function setupSwagger(app: INestApplication, options: SwaggerOptions): void {
  const builder = new DocumentBuilder()
    .setTitle(options.title)
    .setDescription(options.description)
    .setVersion(options.version);
  for (const [name, description] of options.tags ?? []) {
    builder.addTag(name, description);
  }
  builder
    .addTag('health', 'Liveness and readiness probes')
    .addTag('metrics', 'Prometheus scrape endpoint');

  const document = SwaggerModule.createDocument(app, builder.build());
  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
  });
}
