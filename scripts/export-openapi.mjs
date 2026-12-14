#!/usr/bin/env node
// Writes a service's OpenAPI document to <service>/openapi.json, without a server, a database
// or a broker. Run from the service's folder (its `openapi` script, via `pnpm openapi`), after
// `nest build`: it loads the compiled AppModule and swagger.options from dist/.
//
// The document is the one the service serves at /docs-json: both come from
// createSwaggerDocument (@payops/common) and the service's swaggerOptions().
//
// Clients such as the ops console generate their API types from these files, so a DTO change
// shows up as a diff in openapi.json and as a type error in the client.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const serviceDir = process.cwd();
const distDir = join(serviceDir, 'dist');
const outFile = join(serviceDir, 'openapi.json');
if (!existsSync(join(distDir, 'app.module.js'))) {
  console.error(
    `${distDir}/app.module.js not found: build the service first (nx runs build before openapi)`,
  );
  process.exit(1);
}

// Resolve Nest and @payops/common the way the service does (its own node_modules), so
// there is one copy of each, as at runtime.
const requireFromService = createRequire(join(serviceDir, 'package.json'));

loadExampleEnv();

const { NestFactory } = requireFromService('@nestjs/core');
const { createSwaggerDocument } = requireFromService('@payops/common');
const { AppModule } = requireFromService(join(distDir, 'app.module.js'));
const { swaggerOptions } = requireFromService(join(distDir, 'swagger.options.js'));

// preview: build the module graph (controllers, routes, DTO metadata) without instantiating
// any provider, so nothing connects to Postgres, RabbitMQ or Redis. logger: false keeps
// Nest's bootstrap messages out of the output.
const app = await NestFactory.create(AppModule, { preview: true, logger: false });
const document = createSwaggerDocument(app, swaggerOptions());
writeFileSync(outFile, `${JSON.stringify(document, null, 2)}\n`);
console.log(
  `${relativeName(outFile)}: ${Object.keys(document.paths).length} paths, ` +
    `${Object.keys(document.components?.schemas ?? {}).length} schemas`,
);

/**
 * Loads the service's .env.example into process.env (without overriding variables already
 * set). Env validation runs as soon as AppModule is loaded, so the required settings must be
 * present; the example file has valid synthetic values for all of them. Nothing connects, so
 * the values are never used.
 * @throws Error when the service has no .env.example.
 */
function loadExampleEnv() {
  const file = join(serviceDir, '.env.example');
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2];
    }
  }
}

/** The output path relative to the repository root, for the log line. */
function relativeName(path) {
  return path.slice(join(serviceDir, '..', '..').length + 1).replaceAll('\\', '/');
}
