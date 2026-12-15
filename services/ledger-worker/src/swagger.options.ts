import { join } from 'node:path';
import { type SwaggerOptions, readPackageVersion } from '@payops/common';

/**
 * The OpenAPI document's title, description and version. One definition for the served docs
 * (main.ts) and the exported spec (`pnpm openapi`, scripts/export-openapi.mjs).
 *
 * @returns The options for setupSwagger / createSwaggerDocument.
 */
export function swaggerOptions(): SwaggerOptions {
  return {
    title: 'PayOps Ledger Worker',
    description:
      'Consumes payment events from the queue and records them in the double-entry ledger. ' +
      'Serves the operations endpoints: ledger transactions, merchant balances and dead letters.',
    // __dirname is dist/ at runtime; package.json sits one level up.
    version: readPackageVersion(join(__dirname, '..')),
  };
}
