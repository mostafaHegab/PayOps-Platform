/**
 * TypeORM DataSource for the migration CLI only; the app connects through DatabaseModule
 * (@payops/common), which picks up entities from each module's TypeOrmModule.forFeature.
 * The CLI has no Nest modules, so it finds the same entities by path: every
 * `src/modules/<name>/entities/*.entity.ts`.
 *
 * Commands run from services/ledger-worker/ and read its .env (copy it from .env.example).
 * From the repo root (scripts/migrate.mjs):
 *   pnpm migration:run ledger-worker
 *   pnpm migration:revert ledger-worker
 *   pnpm migration:generate ledger-worker <Name>
 */
import 'dotenv/config';
import { DataSource } from 'typeorm';

export default new DataSource({
  type: 'postgres',
  host: process.env['POSTGRES_HOST'] ?? 'localhost',
  port: Number(process.env['POSTGRES_PORT'] ?? 54321),
  username: process.env['POSTGRES_USER'],
  password: process.env['POSTGRES_PASSWORD'],
  database: process.env['POSTGRES_DB'],
  connectTimeoutMS: 5_000,
  synchronize: false,
  logging: ['query', 'error'],
  // Paths are relative to the working directory (services/ledger-worker/).
  entities: ['src/modules/*/entities/*.entity.ts'],
  migrations: ['migrations/*.ts'],
  migrationsTableName: 'typeorm_migrations',
  // Each migration in its own transaction (TypeORM's default is one for all of them), so a
  // migration can opt out with `transaction = false`, e.g. for CREATE INDEX CONCURRENTLY.
  migrationsTransactionMode: 'each',
});
