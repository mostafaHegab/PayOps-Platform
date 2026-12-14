import { join } from 'node:path';
import { type SwaggerOptions, readPackageVersion } from '@payops/common';

/**
 * The OpenAPI document's title, description, version and tags. One definition for the served
 * docs (main.ts) and the exported spec (`pnpm openapi`, scripts/export-openapi.mjs).
 *
 * @returns The options for setupSwagger / createSwaggerDocument.
 */
export function swaggerOptions(): SwaggerOptions {
  return {
    title: 'PayOps Webhook API',
    description: 'Ingests payment-provider webhooks and hands them to the ledger pipeline.',
    // __dirname is dist/ at runtime; package.json sits one level up.
    version: readPackageVersion(join(__dirname, '..')),
    tags: [
      ['webhooks', 'Inbound payment-provider events'],
      ['webhook-events', 'Stored webhook events, for operations staff (internal)'],
    ],
  };
}
