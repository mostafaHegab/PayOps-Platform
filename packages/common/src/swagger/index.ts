import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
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

/**
 * Reads `version` from the package.json in `dir`.
 *
 * @param dir The service root (where its package.json is).
 * @returns The version string.
 */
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

/**
 * Builds the service's OpenAPI document from its controllers and DTO decorators. Used by
 * setupSwagger (served at /docs-json) and by `pnpm openapi` (written to openapi.json), so both
 * are the same document.
 *
 * @param app The application; may be created in preview mode (no providers instantiated),
 *   since only the controllers' metadata is read.
 * @param options Title, description, version and tags.
 * @returns The OpenAPI document.
 */
export function createSwaggerDocument(
  app: INestApplication,
  options: SwaggerOptions,
): OpenAPIObject {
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
  return SwaggerModule.createDocument(app, builder.build());
}

/**
 * Serves Swagger UI at /docs and the raw OpenAPI document at /docs-json.
 *
 * @param app The application.
 * @param options Title, description, version and tags.
 */
export function setupSwagger(app: INestApplication, options: SwaggerOptions): void {
  const document = createSwaggerDocument(app, options);
  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
  });
}
