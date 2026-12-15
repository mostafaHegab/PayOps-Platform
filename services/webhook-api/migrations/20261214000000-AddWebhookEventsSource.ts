import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds webhook_events.source: 'provider' for signed webhooks, 'manual' for events created by
 * operations staff. Backward compatible (expand): the running app version doesn't write the
 * column, and the default fills it.
 *
 * Both statements are cheap on a large table:
 * - ADD COLUMN with a constant default (Postgres 11+) only changes the catalog; existing rows
 *   read the default without being rewritten.
 * - The CHECK is added NOT VALID, so it applies to new rows at once without scanning the
 *   existing ones under the ACCESS EXCLUSIVE lock that ALTER TABLE takes. The next migration
 *   validates it in its own transaction, under a lock that doesn't block writes.
 */
export class AddWebhookEventsSource20261214000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE webhook_events ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'provider'`,
    );
    await queryRunner.query(
      `ALTER TABLE webhook_events ADD CONSTRAINT chk_webhook_events_source
         CHECK (source IN ('provider','manual')) NOT VALID`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Drops the constraint with it.
    await queryRunner.query('ALTER TABLE webhook_events DROP COLUMN source');
  }
}
