import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Replaces the received_at index with one on (received_at, id) for the event list's keyset
 * pagination: ORDER BY received_at DESC, id DESC and WHERE (received_at, id) < (...) are
 * both served by it (scanned backwards). The old index is a prefix of the new one, so it's
 * redundant; dropping it is safe for the running app version, which doesn't name it.
 *
 * CONCURRENTLY builds the index without blocking INSERTs, so webhooks keep being accepted
 * while it builds on a large table. It can't run inside a transaction, hence
 * `transaction = false` (the data source runs each migration in its own transaction by
 * default). Each statement is its own query: a multi-statement string runs as one implicit
 * transaction, which CONCURRENTLY also refuses.
 *
 * Reverting: TypeORM honours `transaction = false` when running migrations but not when
 * reverting them, so revert this one with `pnpm migration:revert webhook-api -t none`.
 *
 * If the build fails halfway, Postgres leaves an INVALID index behind; drop it
 * (`DROP INDEX CONCURRENTLY idx_webhook_events_received_at_id`) and run the migration again.
 */
export class IndexWebhookEventsReceivedAtId20261212000000 implements MigrationInterface {
  transaction = false;

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX CONCURRENTLY idx_webhook_events_received_at_id ON webhook_events (received_at, id)',
    );
    await queryRunner.query('DROP INDEX CONCURRENTLY IF EXISTS idx_webhook_events_received_at');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    if (queryRunner.isTransactionActive) {
      // Fail with the fix instead of Postgres's "cannot run inside a transaction block".
      throw new Error('Revert this migration without a transaction: migration:revert -t none');
    }
    await queryRunner.query(
      'CREATE INDEX CONCURRENTLY idx_webhook_events_received_at ON webhook_events (received_at)',
    );
    await queryRunner.query('DROP INDEX CONCURRENTLY IF EXISTS idx_webhook_events_received_at_id');
  }
}
