import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Validates chk_webhook_events_source, added NOT VALID by the previous migration. VALIDATE
 * scans the table under SHARE UPDATE EXCLUSIVE, which lets INSERTs continue, so webhooks are
 * accepted while it runs. A separate migration so it runs in its own transaction: in the
 * same one, ALTER TABLE's ACCESS EXCLUSIVE lock would still be held during the scan.
 */
export class ValidateWebhookEventsSource20261214000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE webhook_events VALIDATE CONSTRAINT chk_webhook_events_source',
    );
  }

  async down(): Promise<void> {
    // Nothing to undo: a validated constraint is what the previous migration's down() drops.
  }
}
