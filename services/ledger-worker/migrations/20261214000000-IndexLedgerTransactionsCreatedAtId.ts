import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Index on ledger_transactions (created_at, id) for the transaction list's keyset
 * pagination: ORDER BY created_at DESC, id DESC and WHERE (created_at, id) < (...) are both
 * served by it (scanned backwards).
 *
 * CONCURRENTLY builds it without blocking the worker's INSERTs. It can't run inside a
 * transaction, hence `transaction = false`, and each statement is its own query. Revert with
 * `pnpm migration:revert ledger-worker -t none` (TypeORM ignores the flag when reverting).
 * If the build fails halfway, drop the INVALID index it leaves
 * (`DROP INDEX CONCURRENTLY idx_ledger_transactions_created_at_id`) and run it again.
 */
export class IndexLedgerTransactionsCreatedAtId20261214000000 implements MigrationInterface {
  transaction = false;

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX CONCURRENTLY idx_ledger_transactions_created_at_id ON ledger_transactions (created_at, id)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    if (queryRunner.isTransactionActive) {
      // Fail with the fix instead of Postgres's "cannot run inside a transaction block".
      throw new Error('Revert this migration without a transaction: migration:revert -t none');
    }
    await queryRunner.query(
      'DROP INDEX CONCURRENTLY IF EXISTS idx_ledger_transactions_created_at_id',
    );
  }
}
